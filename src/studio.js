// Light for every scene: a room with a tall window, plus soft shadows that are worked out once.
import * as T from 'three';

const dir = (az, el, r) => { az *= Math.PI / 180; el *= Math.PI / 180; return new T.Vector3(Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r, -Math.cos(az) * Math.cos(el) * r); };
export const SUN = [-.62, 1.2, -.92];

export function studio(renderer, ground) {
  const s = new T.Scene();
  s.add(new T.Mesh(new T.SphereGeometry(30, 48, 32), new T.ShaderMaterial({
    side: T.BackSide,
    uniforms: { g: { value: new T.Color(ground) } },
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 p; uniform vec3 g; void main(){
      float y = normalize(p).y;
      vec3 n = normalize(p); float back = smoothstep(.2, -1., n.z);
      vec3 wall = mix(vec3(.80,.775,.735), vec3(.36,.345,.325), smoothstep(.0, .8, y)) * mix(1.12, .72, back);
      gl_FragColor = vec4(mix(g * .85, wall, smoothstep(-.06, .05, y)), 1.); }`
  })));
  const pane = (x, y, z, w, h, k) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(k, k * .985, k * .95), side: T.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  // the window: a steel factory frame, seven panes wide and eight high, seen over the back of the cup
  const win = new T.Group(); s.add(win);
  for (let c = 0; c < 5; c++) for (let r = 0; r < 7; r++) {
    const m = new T.Mesh(new T.PlaneGeometry(1.5, 1.5), new T.MeshBasicMaterial({ color: new T.Color(8.5, 8.2, 7.6), side: T.DoubleSide }));
    m.position.set((c - 2) * 1.86, (r - 3) * 1.86, 0); win.add(m);
  }
  win.position.copy(dir(-17.5, 47, 19)); win.lookAt(0, 0, 0);
  pane(15, 9, 12, 9, 13, 2.6); pane(-18, 5, 9, 6, 10, 1.1);
  const g = new T.PMREMGenerator(renderer), t = g.fromScene(s, 0, .1, 100, { size: 512 }).texture;
  g.dispose();
  return t;
}

// Area-light shadow on a flat plane: flatten the meshes along many light directions and average them.
export function bakeShadow(renderer, meshes, y, half, size = 512) {
  const rt = new T.WebGLRenderTarget(size, size, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
  const cam = new T.OrthographicCamera(-half, half, half, -half, .1, 100);
  cam.position.set(0, 50, 0); cam.up.set(0, 0, -1); cam.lookAt(0, 0, 0);
  const sun = 90, sky = 110, acc = new T.Scene(), one = new T.WebGLRenderTarget(size, size);
  const flat = new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide });
  const s = new T.Scene(), list = meshes.map(m => { const c = new T.Mesh(m.geometry, flat); c.matrixAutoUpdate = false; c.frustumCulled = false; s.add(c); return [c, m]; });
  const add = new T.MeshBasicMaterial({ map: one.texture, transparent: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, depthTest: false });
  const q = new T.Mesh(new T.PlaneGeometry(2, 2), add), qc = new T.OrthographicCamera(-1, 1, 1, -1, -1, 1); acc.add(q);
  const old = renderer.autoClear, cc = renderer.getClearColor(new T.Color()), ca = renderer.getClearAlpha();
  renderer.setClearColor(0, 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.autoClear = false;
  const P = new T.Matrix4(), rnd = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
  for (let i = 0; i < sun + sky; i++) {
    let d;
    if (i < sun) d = new T.Vector3(SUN[0] + (rnd(i + 1, 2) - .5) * .8, SUN[1] + (rnd(i + 1, 3) - .5) * .7, SUN[2] + (rnd(i + 1, 5) - .5) * .5);
    else { const u = rnd(i - sun + 1, 2), v = rnd(i - sun + 1, 3) * 6.2832, r = Math.sqrt(u) * .98; d = new T.Vector3(r * Math.cos(v), Math.sqrt(1 - r * r), r * Math.sin(v)); }
    const kx = -d.x / d.y, kz = -d.z / d.y;
    P.set(1, kx, 0, -kx * y, 0, 0, 0, y, 0, kz, 1, -kz * y, 0, 0, 0, 1);
    for (const [c, m] of list) { m.updateWorldMatrix(true, false); c.matrix.multiplyMatrices(P, m.matrixWorld); }
    renderer.setRenderTarget(one); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(s, cam);
    const k = i < sun ? .46 / sun : .60 / sky; add.color.setRGB(k, k, k);
    renderer.setRenderTarget(rt); renderer.render(acc, qc);
  }
  renderer.setRenderTarget(null); renderer.autoClear = old; renderer.setClearColor(cc, ca); one.dispose();
  return rt.texture;
}

export function shadowPlane(tex, y, half, color, k = 1) {
  const m = new T.Mesh(new T.PlaneGeometry(half * 2, half * 2), new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { t: { value: tex }, c: { value: new T.Color(color) }, k: { value: k } },
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 u; uniform sampler2D t; uniform vec3 c; uniform float k; void main(){
      vec2 e = smoothstep(0., .12, u) * smoothstep(0., .12, 1. - u);
      float a = min(texture2D(t, u).r * k, 1.) * e.x * e.y;
      gl_FragColor = vec4(c, a);
      #include <colorspace_fragment>
    }`
  }));
  m.rotation.x = -Math.PI / 2; m.position.y = y; m.renderOrder = -1;
  return m;
}
