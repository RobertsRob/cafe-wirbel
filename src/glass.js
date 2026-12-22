// One glass, filled with whatever is chosen from the menu. Heights are millilitres.
import * as T from 'three';
import { studio, bakeShadow, shadowPlane, SUN } from './studio.js';
import { lathe } from './shapes.js';

const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b), ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const FULL = 265, H = 2.62, R0 = .80, R1 = 1.0, MAX = 6;

// each layer: how much, colour, how far it bleeds into the next one, foam or not
export const DRINKS = {
  espresso: [[25, '#1b0903', 3], [6, '#a8602a', 0]],
  macchiato: [[26, '#230c04', 4], [4, '#9a5a2c', 3], [13, '#f3e6d2', 0, 1]],
  cortado: [[34, '#6b371b', 24], [38, '#9a5f38', 5], [8, '#f0e0c8', 0, 1]],
  flatwhite: [[60, '#86502c', 40], [82, '#ad7547', 5], [10, '#f2e4cf', 0, 1]],
  cappuccino: [[45, '#6f3b1d', 34], [68, '#a0683d', 6], [50, '#f5ead9', 0, 1]],
  latte: [[128, '#ecdabf', 26], [20, '#a5683b', 14], [22, '#4a1f0c', 4], [54, '#f6ecdc', 0, 1]],
  filter: [[222, '#2a0d04', 0]],
  tonic: [[118, '#ead9b0', 46], [44, '#8a4517', 26], [32, '#2a0e05', 3], [6, '#b8783c', 0]],
  kakao: [[196, '#53291a', 5], [26, '#efdcc4', 0, 1]]
};

export class Glass {
  constructor(canvas, { still = false } = {}) {
    this.c = canvas; this.still = still; this.t = 0; this.level = 0; this.tilt = [0, 0]; this.tv = [0, 0]; this.rough = 0; this.look = 0; this.lookTo = 0;
    const r = this.r = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' }); r.toneMapping = T.NeutralToneMapping; r.setClearColor(0, 0);
    const ground = getComputedStyle(document.documentElement).getPropertyValue('--yellow').trim() || '#f5b81c';
    this.scene = new T.Scene(); this.scene.environment = studio(r, ground); this.scene.environmentIntensity = .85; this.cam = new T.PerspectiveCamera(20, 1, .1, 80);
    const key = new T.DirectionalLight('#fff1dc', 1.2); key.position.set(...SUN); this.scene.add(key); const fill = new T.DirectionalLight('#ffffff', .9); fill.position.set(2, 2, 4); this.scene.add(fill);
    this.u = { level: { value: 0 }, tilt: { value: new T.Vector2() }, time: { value: 0 }, rough: { value: 0 }, top: { value: new Float32Array(MAX) }, soft: { value: new Float32Array(MAX) }, foam: { value: new Float32Array(MAX) }, col: { value: Array.from({ length: MAX }, () => new T.Color()) }, cnt: { value: 0 } };
    const wall = new T.CylinderGeometry(1, 1, 1, 96, 60, true); wall.translate(0, .5, 0); const lid = new T.RingGeometry(.0001, 1, 96, 14); lid.rotateX(-Math.PI / 2); lid.translate(0, 1, 0); const floor = new T.CircleGeometry(1, 64); floor.rotateX(Math.PI / 2);
    this.liquid = [wall, lid, floor].map((g, i) => { const m = new T.Mesh(g, this.drink(i === 1)); m.frustumCulled = false; this.scene.add(m); return m; });
    const y0 = -.20, g = this.body = new T.Mesh(lathe([
      [[[0, y0], [R0 - .03, y0]], 0], [[[R0 + .03, y0 + .02], [R0 + .062, y0 + .07], [R0 + .072, 0], [(R0 + R1) / 2 + .072, H / 2], [R1 + .066, H]], 50], [[[R1 + .056, H + .026], [R1 + .034, H + .034], [R1 + .012, H + .024]], 8],
      [[[R1 + .006, H], [(R0 + R1) / 2 + .006, H / 2], [R0 + .012, .06], [R0 - .06, .005]], 40], [[[0, 0]], 0]
    ], 128), this.clear()); g.renderOrder = 3; this.scene.add(g);
    this.jet = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 24, 40, true), new T.MeshPhysicalMaterial({ color: '#2a0e05', roughness: .18, clearcoat: 1 })); this.jet.geometry.translate(0, .5, 0); this.jet.visible = false; this.scene.add(this.jet);
    this.jet.material.onBeforeCompile = s => { s.uniforms.time = this.u.time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float time;').replace('#include <begin_vertex>', 'vec3 transformed = position; float q = position.y; transformed.xz *= (1. + .35 * q + .16 * sin(q * 34. + time * 30.) * (1. - q)); transformed.x += .5 * sin(q * 9. + time * 11.) * (1. - q) * q;'); };
    const cast = new T.Mesh(new T.CylinderGeometry(R1 + .05, R0 + .05, H + .2, 64)); cast.position.y = H / 2 - .1; cast.updateMatrixWorld(true); // a round shadow for a round glass
    this.scene.add(shadowPlane(bakeShadow(r, [cast], y0, 5), y0, 5, '#7a3d00', .62));
    this.resize();
  }
  drink(lid) {
    const m = new T.MeshPhysicalMaterial({ roughness: .34, clearcoat: lid ? .7 : .0, clearcoatRoughness: .12, side: T.DoubleSide });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, this.u); m.userData.s = s;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        uniform float level, time, rough; uniform vec2 tilt; varying vec3 lp; varying float lv;`).replace('#include <begin_vertex>', `
        float hh = position.y * level, rr = mix(${R0.toFixed(3)}, ${R1.toFixed(3)}, hh / ${H.toFixed(3)}) - .004; vec3 transformed = vec3(position.x * rr, hh, position.z * rr);
        float wave = dot(tilt, transformed.xz) + rough * .011 * (sin(transformed.x * 9. + time * 10.) + sin(transformed.z * 8. - time * 9.) + sin((transformed.x + transformed.z) * 5. + time * 7.)) ; lv = level + wave;
        transformed.y = position.y * max(lv, 0.); lp = transformed;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform float level, time, rough, cnt; uniform float top[${MAX}], soft[${MAX}], foam[${MAX}]; uniform vec3 col[${MAX}]; varying vec3 lp; varying float lv;
        float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + 1.), f.x), f.y), f.z); }
        vec4 layer(float y, vec3 p){ float a = 0.; vec4 c = vec4(col[0], foam[0]);
          for (int i = 0; i < ${MAX - 1}; i++) { if (float(i) >= cnt - 1.) break; float w = soft[i] * (1. + rough * 2.) + rough * .05 + .006; a = smoothstep(top[i] - w * .5, top[i] + w * .5, y); c = mix(c, vec4(col[i + 1], foam[i + 1]), a); } return c; }`)
        .replace('#include <color_fragment>', `
        vec3 sp = vec3(lp.x, lp.y * 1.1, lp.z); float sw = n3(sp * 2.6 + vec3(0., -time * .9, time * .25)) - .5 + (n3(sp * 6. + vec3(time * .5, -time * 1.6, 0.)) - .5) * .5;
        float still = (n3(sp * vec3(2.2, .6, 2.2) + vec3(time * .05)) - .5);
        ${lid ? 'vec4 L = vec4(col[int(max(cnt - 1., 0.))], foam[int(max(cnt - 1., 0.))]); float e = length(lp.xz); L.rgb = mix(L.rgb, L.rgb * vec3(.78, .60, .42), smoothstep(.72, .98, e) * L.a * .8);' : 'vec4 L = layer(lp.y + sw * rough * .55 + still * .035, lp);'}
        L.rgb *= 1. + .10 * (n3(lp * 60.) - .5) * L.a; L.rgb *= mix(.80, 1.04, smoothstep(-.1, 1., lp.y / max(lv, .3))); diffuseColor.rgb = L.rgb;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.30, .75, L.a);');
    };
    return m;
  }
  clear() { // clear glass: only what it reflects, and a darker line where it is seen edge-on
    const m = new T.MeshPhysicalMaterial({ color: '#000', roughness: .03, metalness: 0, transparent: true, side: T.DoubleSide, depthWrite: false, envMapIntensity: 1.15 });
    m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `
      float f = 1. - abs(dot(normalize(vViewPosition), normal)); float edge = smoothstep(.62, 1., f); vec3 sp = outgoingLight; float l = clamp(max(sp.r, max(sp.g, sp.b)), 0., 1.);
      float al = clamp(l * .9 + edge * .34 + .035, 0., 1.); outgoingLight = mix(vec3(.36, .22, .07), vec3(1.), clamp(l * 1.6, 0., 1.)); diffuseColor.a = al;\n#include <opaque_fragment>`); };
    return m;
  }
  resize() {
    const w = this.c.clientWidth || 600, h = this.c.clientHeight || 700; this.r.setPixelRatio(this.low ? 1 : Math.min(devicePixelRatio, 2)); this.r.setSize(w, h, false); const a = w / h, tan = Math.tan(this.cam.fov * Math.PI / 360);
    const half = w > 800; // on wide screens the glass stands in the left half and its shadow runs on under the list
    this.cam.aspect = a; this.dist = Math.max(3.9 / (2 * tan), 3.0 / (2 * tan * a * (half ? .5 : 1))); if (half) this.cam.setViewOffset(w, h, w * .25, 0, w, h); else this.cam.clearViewOffset(); this.cam.updateProjectionMatrix();
  }
  pour(name, now) {
    const L = DRINKS[name]; if (!L || name === this.name) return; this.name = name; const first = !this.level, k = H / FULL;
    this.next = { L, k, total: L.reduce((s, l) => s + l[0], 0) * k }; this.phase = first ? 'fill' : 'drain'; this.pt = 0; if (first) this.load(); this.tv[0] += .5; if (now || this.still) { this.load(); this.level = this.next.total; this.phase = null; this.rough = 0; }
  }
  load() {
    let y = 0; const { L, k } = this.next; L.forEach(([ml, c, s, f], i) => { y += ml * k; this.u.top.value[i] = y; this.u.soft.value[i] = s * k; this.u.foam.value[i] = f || 0; this.u.col.value[i].set(c); }); this.u.cnt.value = L.length;
  }
  stir(dx) { this.tv[0] += clamp(dx, -60, 60) * .006; }
  frame(dt) {
    this.t += dt; this.pt += dt; const n = this.next; this.jet.visible = false;
    if (this.phase === 'drain') { this.level += (0 - this.level) * (1 - Math.exp(-dt * 11)); if (this.level < .015) { this.level = 0; this.load(); this.phase = 'fill'; this.pt = 0; } }
    else if (this.phase === 'fill') {
      const T0 = .9 + n.total * .62, p = clamp(this.pt / T0), e = p * p * (3 - 2 * p) * .45 + p * .55; this.level = Math.max(n.total * e, .001); this.rough += (1 - this.rough) * (1 - Math.exp(-dt * 6));
      let i = 0; while (i < this.u.cnt.value - 1 && this.level > this.u.top.value[i]) i++; const j = this.jet; j.visible = p < .97; j.material.color.lerp(this.u.col.value[i], 1 - Math.exp(-dt * 12)); const w = .062 * ss(0, .06, p) * (1 - ss(.86, .97, p)) + .004; j.scale.set(w, 6, w); j.position.y = this.level - .03 + (p > .9 ? (p - .9) * 30 : 0); j.position.x = -.12;
      if (p >= 1) { this.phase = null; this.tv[0] += .25; }
    }
    if (!this.phase || this.phase === 'drain') this.rough *= Math.exp(-dt * 1.5);
    for (let i = 0; i < 2; i++) { this.tv[i] += (-this.tilt[i] * 60 - this.tv[i] * 2.6) * dt; this.tilt[i] = clamp(this.tilt[i] + this.tv[i] * dt, -.16, .16); }
    const u = this.u; u.level.value = this.level; u.time.value = this.t; u.rough.value = this.rough; u.tilt.value.set(...this.tilt); this.liquid.forEach(m => m.visible = this.level > .01);
    this.look += (this.lookTo - this.look) * (1 - Math.exp(-dt * 5)); const y = 1.18, el = .30, d = this.dist;
    this.cam.position.set(Math.sin(this.look * .35) * d * Math.cos(el), y + Math.sin(el) * d, Math.cos(this.look * .35) * d * Math.cos(el)); this.cam.lookAt(0, y, 0); this.r.render(this.scene, this.cam);
  }
}
