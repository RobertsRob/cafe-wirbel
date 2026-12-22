import * as T from 'three';

const smooth = (pts, n) => new T.CatmullRomCurve3(pts.map(p => new T.Vector3(p[0], p[1], 0)), false, 'centripetal').getPoints(n).map(p => new T.Vector2(Math.max(p.x, 0), p.y));
export const lathe = (parts, seg = 128, flip = false) => {
  const pts = []; for (const [p, n] of parts) pts.push(...(n ? smooth(p, n) : p.map(a => new T.Vector2(...a))));
  return new T.LatheGeometry(flip ? pts.reverse() : pts, seg);
};
// closed loop of points per ring, rings joined up, both ends capped to a point
export function loft(rings) {
  const n = rings[0].length, pos = [], idx = [];
  for (const r of rings) for (const p of r) pos.push(p.x, p.y, p.z);
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) {
    const a = i * n + j, b = i * n + (j + 1) % n; idx.push(a, a + n, b, b, a + n, b + n);
  }
  for (const [r, f] of [[0, 1], [rings.length - 1, 0]]) {
    const c = new T.Vector3(); rings[r].forEach(p => c.add(p)); c.divideScalar(n); const k = pos.length / 3; pos.push(c.x, c.y, c.z);
    for (let j = 0; j < n; j++) { const a = r * n + j, b = r * n + (j + 1) % n; f ? idx.push(k, a, b) : idx.push(k, b, a); }
  }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

export const LEVEL = 0, TABLE = -1.46;

export function cupShapes() {
  const cup = lathe([
    [[[0, -.9], [.5, -.86], [.78, -.6], [.94, -.28], [1.0, 0], [1.022, .09]], 40],
    [[[1.03, .118], [1.052, .134], [1.078, .128], [1.092, .10]], 12],
    [[[1.094, .07], [1.082, -.12], [1.03, -.42], [.90, -.76], [.71, -1.04], [.575, -1.17], [.55, -1.22]], 60],
    [[[.55, -1.24], [.555, -1.29], [.545, -1.31], [.50, -1.31], [.485, -1.27], [0, -1.27]], 0]
  ], 160, true);
  const saucer = lathe([
    [[[0, -1.315], [.45, -1.315], [.62, -1.305], [.78, -1.285], [1.15, -1.225], [1.5, -1.13], [1.74, -1.03]], 60],
    [[[1.765, -1.022], [1.782, -1.03], [1.778, -1.05]], 8],
    [[[1.76, -1.066], [1.5, -1.185], [1.15, -1.285], [.92, -1.335], [.86, -1.36]], 30],
    [[[.85, -1.40], [.84, -1.45], [.80, -1.46], [.76, -1.45], [.75, -1.38], [0, -1.37]], 0]
  ], 160, true);
  // handle: a flattened tube swept along an ear
  const ear = new T.CatmullRomCurve3([[1.0, -.10], [1.22, -.035], [1.46, -.085], [1.60, -.28], [1.56, -.52], [1.36, -.72], [1.08, -.835], [.84, -.86]].map(p => new T.Vector3(p[0], p[1], 0)), false, 'centripetal');
  const rings = [], N = 80, M = 28;
  for (let i = 0; i <= N; i++) {
    const t = i / N, c = ear.getPointAt(t), d = ear.getTangentAt(t), nx = -d.y, ny = d.x, end = Math.pow(Math.abs(t - .5) * 2, 6);
    const w = .125 + end * .07, h = .052 + end * .045, r = [];
    for (let j = 0; j < M; j++) { const a = j / M * 6.28319, u = Math.cos(a), v = Math.sin(a); r.push(new T.Vector3(c.x + nx * u * h, c.y + ny * u * h, v * w)); }
    rings.push(r);
  }
  return { cup, saucer, handle: loft(rings) };
}

export function spoonShape() {
  const rings = [], N = 120, M = 36, ss = (a, b, x) => { x = Math.min(Math.max((x - a) / (b - a), 0), 1); return x * x * (3 - 2 * x); };
  for (let i = 0; i <= N; i++) {
    const t = i / N, x = t * 3.0, b = Math.min(x / .86, 1);
    const bowl = Math.pow(Math.max(Math.sin(Math.PI * Math.pow(b, .86)), 0), .62) * .275 * (b < 1 ? 1 : 0);
    const stem = .036 + .062 * ss(1.3, 2.75, x) ;
    const tip = Math.sqrt(Math.max(1 - Math.pow(Math.max((x - 2.86) / .14, 0), 2), 0));
    const w = Math.max(bowl, stem * ss(.72, .9, x) * tip, .008), dep = bowl > .05 ? .115 * Math.pow(bowl / .275, 1.4) : 0;
    const lift = .20 * ss(.62, 1.5, x) - .05 * ss(1.7, 3, x), th = .017 + .012 * ss(.7, 1.1, x) * (1 - ss(1.6, 2.6, x)), r = [];
    for (let j = 0; j < M; j++) {
      const a = j / M * 6.28319, u = Math.cos(a), v = Math.sin(a), k = Math.sign(u) * Math.pow(Math.abs(u), .8);
      r.push(new T.Vector3(x - 1.5, lift - dep * (1 - k * k) + v * th, k * w));
    }
    rings.push(r);
  }
  return loft(rings);
}
