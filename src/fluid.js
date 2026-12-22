// A small fluid solver. It does not carry colour: it carries where each drop came from,
// so the milk stays sharp however long it is stirred, and can find its way back.
import * as T from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const V = 'out vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const H = 'precision highp float; in vec2 u; out vec4 o; uniform vec2 px;\n';
const mat = (f, un) => new T.ShaderMaterial({ glslVersion: T.GLSL3, vertexShader: V, fragmentShader: H + f, uniforms: { px: { value: new T.Vector2() }, ...un }, depthTest: false, depthWrite: false });
const val = v => ({ value: v });

export class Fluid {
  constructor(renderer, n = 256, m = 512) {
    this.r = renderer; this.n = n; this.m = m; this.q = new FullScreenQuad();
    const rt = s => new T.WebGLRenderTarget(s, s, { type: T.HalfFloatType, format: T.RGBAFormat, depthBuffer: false });
    this.v = [rt(n), rt(n)]; this.p = [rt(n), rt(n)]; this.div = rt(n); this.d = [rt(m), rt(m)];
    this.splatM = mat(`uniform sampler2D v; uniform vec2 a, b, f; uniform float r; void main(){
      vec2 x = u * 2. - 1., ab = b - a; float t = clamp(dot(x - a, ab) / max(dot(ab, ab), 1e-6), 0., 1.);
      vec2 q = x - a - ab * t; o = vec4(texture(v, u).xy + f * exp(-dot(q, q) / (r * r)), 0., 1.); }`,
      { v: val(null), a: val(new T.Vector2()), b: val(new T.Vector2()), f: val(new T.Vector2()), r: val(.1) });
    this.advM = mat(`uniform sampler2D v; uniform float dt, k; void main(){
      vec2 w = texture(v, u).xy; float l = length(u * 2. - 1.);
      o = vec4(texture(v, u - w * dt * .5).xy * k * (1. - smoothstep(.90, 1., l)), 0., 1.); }`, { v: val(null), dt: val(0), k: val(1) });
    this.divM = mat(`uniform sampler2D v; void main(){
      float a = texture(v, u + vec2(px.x, 0.)).x - texture(v, u - vec2(px.x, 0.)).x + texture(v, u + vec2(0., px.y)).y - texture(v, u - vec2(0., px.y)).y;
      o = vec4(a * .5, 0., 0., 1.); }`, { v: val(null) });
    this.jacM = mat(`uniform sampler2D p, d; void main(){
      float a = texture(p, u + vec2(px.x, 0.)).x + texture(p, u - vec2(px.x, 0.)).x + texture(p, u + vec2(0., px.y)).x + texture(p, u - vec2(0., px.y)).x;
      o = vec4((a - texture(d, u).x) * .25, 0., 0., 1.); }`, { p: val(null), d: val(null) });
    this.subM = mat(`uniform sampler2D p, v; void main(){
      vec2 g = vec2(texture(p, u + vec2(px.x, 0.)).x - texture(p, u - vec2(px.x, 0.)).x, texture(p, u + vec2(0., px.y)).x - texture(p, u - vec2(0., px.y)).x) * .5;
      o = vec4(texture(v, u).xy - g, 0., 1.); }`, { p: val(null), v: val(null) });
    this.dspM = mat(`uniform sampler2D v, d; uniform float dt, k; void main(){
      vec2 w = texture(v, u).xy * dt; vec2 b = u - w * .5;
      vec2 c = texture(d, b).xy, e = px * 1.2;
      vec2 s = (texture(d, b + vec2(e.x, 0.)).xy + texture(d, b - vec2(e.x, 0.)).xy + texture(d, b + vec2(0., e.y)).xy + texture(d, b - vec2(0., e.y)).xy) * .25;
      o = vec4((mix(c, s, .035) + w) * k, 0., 1.); }`, { v: val(null), d: val(null), dt: val(0), k: val(1) });
    this.idle = 9; this.reset();
  }
  reset() { for (const t of [...this.v, ...this.p, ...this.d, this.div]) { this.r.setRenderTarget(t); this.r.setClearColor(0, 0); this.r.clear(); } this.r.setRenderTarget(null); }
  run(m, to, s) { m.uniforms.px.value.set(1 / s, 1 / s); this.q.material = m; this.r.setRenderTarget(to); this.q.render(this.r); }
  // drag from a to b with a velocity, all in cup units (-1 to 1)
  stir(ax, ay, bx, by, fx, fy, r = .085) {
    const u = this.splatM.uniforms; u.v.value = this.v[0].texture; u.a.value.set(ax, ay); u.b.value.set(bx, by); u.f.value.set(fx, fy); u.r.value = r;
    this.run(this.splatM, this.v[1], this.n); this.v.reverse(); this.idle = 0;
  }
  step(dt) {
    this.idle += dt; if (this.idle > 14) return;
    let u = this.advM.uniforms; u.v.value = this.v[0].texture; u.dt.value = dt; u.k.value = Math.exp(-dt * .9); this.run(this.advM, this.v[1], this.n); this.v.reverse();
    this.divM.uniforms.v.value = this.v[0].texture; this.run(this.divM, this.div, this.n);
    u = this.jacM.uniforms; u.d.value = this.div.texture;
    for (let i = 0; i < 22; i++) { u.p.value = this.p[0].texture; this.run(this.jacM, this.p[1], this.n); this.p.reverse(); }
    u = this.subM.uniforms; u.p.value = this.p[0].texture; u.v.value = this.v[0].texture; this.run(this.subM, this.v[1], this.n); this.v.reverse();
    const back = Math.min(Math.max(this.idle - .6, 0) / 2.5, 1);
    u = this.dspM.uniforms; u.v.value = this.v[0].texture; u.d.value = this.d[0].texture; u.dt.value = dt; u.k.value = Math.exp(-dt * (.05 + back * .85)); this.run(this.dspM, this.d[1], this.m); this.d.reverse();
    this.r.setRenderTarget(null);
  }
}
