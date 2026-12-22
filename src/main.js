import { Cup } from './cup.js';
import { Beans } from './beans.js';
import { Glass } from './glass.js';

const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)], root = document.documentElement;
const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const gl = (() => { try {
  const g = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: true }); if (!g || !g.getExtension('EXT_color_buffer_float')) return false;
  const i = g.getExtension('WEBGL_debug_renderer_info'), n = i ? g.getParameter(i.UNMASKED_RENDERER_WEBGL) : ''; g.getExtension('WEBGL_lose_context')?.loseContext();
  return !/swiftshader|llvmpipe|basic render|software/i.test(n); // without a graphics chip the still pictures look better
} catch { return false; } })();
if (calm) root.classList.add('calm');
if (!gl) root.classList.add('flat');

// opening hours, always in Hamburg time
let said;
function now() {
  const at = d => Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', weekday: 'short', day: 'numeric', month: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(d).map(p => [p.type, p.value]));
  const hours = p => { const k = +p.day + '.' + +p.month; if (['25.12', '26.12', '1.1'].includes(k)) return null; if (['24.12', '31.12'].includes(k)) return [8, 14]; return [/Sat|Sun/.test(p.weekday) ? 9 : 8, 18]; };
  const t0 = new Date(), p = at(t0), h = hours(p), t = +p.hour + p.minute / 60; let s;
  if (h && t >= h[0] && t < h[1]) s = `Heute geöffnet bis ${h[1]} Uhr`;
  else if (h && t < h[0]) s = `Öffnet heute um ${h[0]} Uhr`;
  else for (let i = 1; i < 5; i++) { const q = at(new Date(+t0 + i * 864e5)), n = hours(q); if (n) { s = `Geschlossen, öffnet ${i === 1 ? 'morgen' : 'am ' + { Mon: 'Montag', Tue: 'Dienstag', Wed: 'Mittwoch', Thu: 'Donnerstag', Fri: 'Freitag', Sat: 'Samstag', Sun: 'Sonntag' }[q.weekday]} um ${n[0]} Uhr`; break; } }
  if (s !== said) $('[data-now]').textContent = said = s;
}
now(); setInterval(now, 6e4);

const hero = $('.hero'), roast = $('.roast'), menu = $('.menu'), grow = $('.grow'), intro = $('.intro'), hint = $('.hint'), items = $$('.say li'), min = $('[data-min]'), deg = $('[data-deg]');
const through = e => { const b = e.getBoundingClientRect(), r = b.height - innerHeight; return r > 1 ? clamp(-b.top / r) : 0; };

// bean time and temperature along the roast (0 to 1)
const CURVE = [[0, 0, 24], [.36, 270, 150], [.62, 520, 196], [1, 620, 208]];
function reading(t) { let i = 1; while (i < 3 && t > CURVE[i][0]) i++; const a = CURVE[i - 1], b = CURVE[i], k = clamp((t - a[0]) / (b[0] - a[0])); return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }

const put = (e, s) => { if (e.said !== s) e.textContent = e.said = s; }; // write only what changed
const scenes = [];
function scene(el, make, tick) { const s = { el, make, tick, on: false, it: null }; scenes.push(s); if (gl) new IntersectionObserver(([e]) => { s.near = e.isIntersecting; }, { rootMargin: '70% 0px' }).observe(el); if (gl) new IntersectionObserver(([e]) => { s.on = e.isIntersecting; }).observe(el); return s; }

const cup = scene(hero, () => new Cup($('canvas', hero), { still: calm }), it => { it.want = calm ? 1 : clamp(through(hero) / .86); });
const beans = scene(roast, () => { const b = new Beans($('canvas', roast), { still: calm }); if (calm) b.settle(700); return b; }, it => { const p = through(roast); it.want = calm ? .8 : clamp((p - .05) / .80); it.open = !calm && p > .925; });
const glass = scene(menu, () => { const g = new Glass($('canvas', menu), { still: calm }); return g; }, it => { if (!it.name && (calm || $('.glass').getBoundingClientRect().top < innerHeight * .55)) it.pour($('[aria-checked=true]').dataset.d); });

let last = performance.now(), slow = 0, cut = false, made = 0, busy = 0;
for (const t of ['scroll', 'pointermove', 'touchmove']) addEventListener(t, () => { busy = performance.now(); }, { passive: true });
// materials are prepared in the background so that nothing stutters while they are
function build(s) {
  let it; try { it = s.it = s.make(); } catch (e) { console.warn(e); root.classList.add('flat'); s.make = null; return; }
  s.tick(it); (it.r.compileAsync ? it.r.compileAsync(it.scene, it.cam) : Promise.resolve()).catch(() => {}).then(() => requestAnimationFrame(() => { it.frame(calm ? .016 : .001); if (calm) it.frame(.016); s.ready = true; s.el.classList.add('ready'); }));
}
function frame(n) {
  const ms = n - last, dt = clamp(ms / 1000, 0, .05); last = n;
  const p = through(hero);
  if (!calm && gl) {
    const c = cup.it ? cup.it.p : 0, a = clamp((c - .74) / .2); intro.style.opacity = a; intro.style.visibility = a > .02 ? 'visible' : 'hidden'; hint.style.opacity = clamp(1 - p * 14); hero.classList.toggle('out', c > .46);
  }
  if (!calm) { const b = grow.getBoundingClientRect(); if (b.top < innerHeight && b.bottom > 0) { const k = clamp(1 - b.top / (innerHeight * .85)); grow.style.setProperty('--g', (k * k * (3 - 2 * k)).toFixed(4)); } }
  for (const s of scenes) {
    // build a scene when it comes near, or ahead of time while the opening is at rest and nobody is moving
    const rest = cup.ready && cup.it.t > 3.9 && n - busy > 500;
    if (gl && !s.it && s.make && (s.on || s.near || rest) && n - made > 350 && scenes.every(o => !o.it || o.ready)) { made = n; build(s); }
    if (s.ready && !calm) { if (s.on) { s.tick(s.it); s.it.frame(dt); } else if (s === beans && (s.warm = (s.warm || 0) + 1) < 14) s.it.settle(18); }
  }
  if (beans.ready && !calm) {
    const t = beans.it.roast, [m, d] = reading(t), sec = Math.round(m), k = t < .17 ? 0 : t < .52 ? 1 : t < .84 ? 2 : 3;
    items.forEach((li, i) => li.classList.toggle('on', i === k)); put(min, Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')); put(deg, String(Math.round(d)));
  }
  // on a slow machine draw fewer pixels rather than fewer frames
  if (!cut && document.visibilityState === 'visible' && scenes.every(s => !s.it || s.ready) && scenes.some(s => s.ready && s.on)) { slow = slow * .97 + ms * .03; if (slow > 30 && n - made > 2500) { cut = true; for (const s of scenes) if (s.it) { s.it.low = true; s.it.resize(); } } }
  requestAnimationFrame(frame);
}
(document.fonts ? Promise.race([document.fonts.load('800 40px "Golos Text"', 'Wirbel'), new Promise(r => setTimeout(r, 2500))]) : Promise.resolve()).then(() => requestAnimationFrame(n => { last = n; frame(n); }));

if (gl && !calm) {
  hero.addEventListener('pointermove', e => cup.it && cup.it.move(e.clientX, e.clientY));
  hero.addEventListener('pointerleave', () => { if (cup.it) cup.it.last = null; });
  roast.addEventListener('pointermove', e => beans.it && beans.it.point(e.clientX, e.clientY));
  for (const t of ['pointerleave', 'pointerup', 'pointercancel']) roast.addEventListener(t, e => { if (beans.it && (t === 'pointerleave' || e.pointerType === 'touch')) beans.it.point(null); });
  let gx = null; $('.glass').addEventListener('pointermove', e => { const g = glass.it; if (!g) return; const b = $('.glass').getBoundingClientRect(); g.lookTo = (e.clientX - b.left) / b.width * 2 - 1; if (gx !== null) g.stir(e.clientX - gx); gx = e.clientX; });
  $('.glass').addEventListener('pointerleave', () => { gx = null; if (glass.it) glass.it.lookTo = 0; });
}
let rw = innerWidth, rh = innerHeight, rt;
addEventListener('resize', () => { if (innerWidth === rw && Math.abs(innerHeight - rh) < 130 && innerWidth < 800) return; clearTimeout(rt); rt = setTimeout(() => { rw = innerWidth; rh = innerHeight; for (const s of scenes) if (s.it) { s.it.resize(); if (calm) s.it.frame(.016); } }, 120); });

// drinks: a choice stays a choice, clicking it again changes nothing
const opts = $$('.drinks button'), note = $('.note');
function pick(b, focus) { for (const o of opts) { const on = o === b; o.setAttribute('aria-checked', on); o.tabIndex = on ? 0 : -1; } note.textContent = b.dataset.n; if (glass.it) { glass.it.pour(b.dataset.d); if (calm) glass.it.frame(.016); } if (focus) b.focus(); }
opts.forEach((b, i) => { b.tabIndex = b.getAttribute('aria-checked') === 'true' ? 0 : -1; b.addEventListener('click', () => pick(b)); b.addEventListener('keydown', e => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); pick(opts[(i + d + opts.length) % opts.length], true); } }); });
window.wirbel = { cup, beans, glass };
