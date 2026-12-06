/* =========================================================
   CINEMA — a pixel film in six scenes
   A live, scroll-driven pixel world: scrolling walks the
   character through one day (dawn → night), past one landmark
   per scene. No libraries; everything is drawn by hand.
   ========================================================= */
(() => {
'use strict';

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- tiny math kit ---------- */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp  = (a, b, t) => a + (b - a) * t;
const hex   = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix   = (a, b, t) => [0, 1, 2].map(i => Math.round(lerp(a[i], b[i], t)));
const css   = (c, a = 1) => a >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`;
function mulberry32(a){ return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function makeNoise(seed){
  const r = mulberry32(seed), v = Array.from({ length: 1024 }, r);
  const at = i => v[((i % 1024) + 1024) % 1024];
  const n = x => { const i = Math.floor(x), f = x - i, s = f * f * (3 - 2 * f); return lerp(at(i), at(i + 1), s); };
  return x => n(x) * .6 + n(x * 2.1 + 17) * .28 + n(x * 4.3 + 41) * .12;
}
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];

/* ---------- 3×5 pixel font ---------- */
const GLYPH = {
  A:'010101111101101', B:'110101110101110', C:'011100100100011', D:'110101101101110', E:'111100110100111',
  F:'111100110100100', G:'011100101101011', H:'101101111101101', I:'111010010010111', J:'001001001101010',
  K:'101101110101101', L:'100100100100111', M:'101111111101101', N:'110101101101101', O:'010101101101010',
  P:'110101110100100', Q:'010101101110011', R:'110101110101101', S:'011100010001110', T:'111010010010010',
  U:'101101101101111', V:'101101101101010', W:'101101111111101', X:'101101010101101', Y:'101101010010010',
  Z:'111001010100111', 0:'111101101101111', 1:'010110010010111', 2:'110001010100111', 3:'110001010001110',
  4:'101101111001001', 5:'111100110001110', 6:'011100111101111', 7:'111001010010010', 8:'111101111101111',
  9:'111101111001110', '-':'000000111000000', '.':'000000000000010', ' ':'000000000000000'
};
function pixText(ctx, str, x, y, color){
  ctx.fillStyle = color;
  [...str.toUpperCase()].forEach((ch, k) => {
    const g = GLYPH[ch] || GLYPH[' '];
    for (let i = 0; i < 15; i++) if (g[i] === '1') ctx.fillRect(x + k * 4 + (i % 3), y + ((i / 3) | 0), 1, 1);
  });
}
function pixDisc(ctx, cx, cy, r){
  for (let dy = -r; dy <= r; dy++){ const w = Math.floor(Math.sqrt(r * r - dy * dy)); ctx.fillRect(cx - w, cy + dy, w * 2 + 1, 1); }
}

/* ---------- the character (12×18, facing right) ---------- */
const PAL = { h:'#2a1c14', s:'#c98a5e', S:'#a86c45', e:'#1a1210', o:'#ff6a3d', O:'#c94a2a', j:'#3550a0', J:'#263a78', k:'#1a1a22' };
const TOP = [
  '...hhhhh....',
  '..hhhhhhh...',
  '..hhhhhhhh..',
  '..hhsssss...',
  '..hssssess..',
  '..Sssssss...',
  '...SsssS....',
  '..ooooooo...',
  '.ooooooooo..',
  '.ooOoooooo..',
  '.soOooooos..',
  '..OOOOOOO...'
];
const LEGS = {
  stand:['..jjjjjjj...', '..jjj.jjj...', '..jjj.jjj...', '..JJJ.JJJ...', '..jjj.jjj...', '.kkkk.kkkk..'],
  stride:['..jjjjjjj...', '.jjj...jjj..', '.jjj...jjj..', 'jjJ.....JJj.', 'jj.......jj.', 'kkk......kkk'],
  pass:['..jjjjjjj...', '...jjjjj....', '...jjjJj....', '...jJjjJ....', '...jj.jj....', '..kkk.kkk...']
};
function spriteCanvas(rows, flip){
  const c = document.createElement('canvas'); c.width = 12; c.height = rows.length;
  const x = c.getContext('2d');
  rows.forEach((row, y) => [...row].forEach((ch, i) => {
    if (PAL[ch]){ x.fillStyle = PAL[ch]; x.fillRect(flip ? 11 - i : i, y, 1, 1); }
  }));
  return c;
}
const FRAMES = ['stand', 'stride', 'pass', 'stride', 'pass'].map(k => [spriteCanvas(TOP.concat(LEGS[k]), false), spriteCanvas(TOP.concat(LEGS[k]), true)]);

/* ---------- time of day: palette keyframes along the scroll ---------- */
const KEYS = [
  { t:0,   skyTop:'#2b2d5e', skyBot:'#f6a46b', far:'#6a5a86', mid:'#45406c', near:'#2a294c', ground:'#2a2238', grass:'#4b6b4a', night:.25 }, // dawn
  { t:.2,  skyTop:'#3a7bd5', skyBot:'#b6e6ff', far:'#86a7cc', mid:'#4f8a6b', near:'#2f6a48', ground:'#5a3d2b', grass:'#62b050', night:0 },   // morning
  { t:.42, skyTop:'#2e6cc2', skyBot:'#ffdca6', far:'#93a2c2', mid:'#4c7c5c', near:'#2d5c40', ground:'#523726', grass:'#5a9e48', night:0 },   // afternoon
  { t:.62, skyTop:'#4a2f6e', skyBot:'#ff8a4c', far:'#8a4f6e', mid:'#53365a', near:'#2f2140', ground:'#2a1b2a', grass:'#4a5a3a', night:.15 },// sunset
  { t:.8,  skyTop:'#140f33', skyBot:'#5b3a7a', far:'#3a2f5c', mid:'#261f45', near:'#171431', ground:'#120f22', grass:'#253a35', night:.75 },// dusk
  { t:1,   skyTop:'#05060f', skyBot:'#1a1d44', far:'#1f2244', mid:'#151732', near:'#0d0e22', ground:'#090a16', grass:'#18282a', night:1 }    // night
].map(k => Object.fromEntries(Object.entries(k).map(([n, v]) => [n, typeof v === 'string' ? hex(v) : v])));
function palette(t){
  let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1].t) i++;
  const a = KEYS[i], b = KEYS[i + 1], f = clamp((t - a.t) / (b.t - a.t), 0, 1);
  const out = {};
  for (const k in a) out[k] = typeof a[k] === 'number' ? lerp(a[k], b[k], f) : mix(a[k], b[k], f);
  return out;
}

/* =========================================================
   WORLD
   ========================================================= */
const canvas = $('#world');
const ctx = canvas.getContext('2d', { alpha: false });
const H = 180, HORIZON = 116, GROUND = 150;
let W = 320, scale = 1, visX0 = 0, visW = 320, charX = 100;
const WORLD = 1700;                       // how far the walk goes over the whole page
const nFar = makeNoise(7), nMid = makeNoise(23), nGrass = makeNoise(91);
const rnd = mulberry32(2026);
const STARS = Array.from({ length: 90 }, () => ({ x: rnd(), y: rnd() * HORIZON * .82, p: rnd() * 6.28, b: rnd() }));
const CLOUDS = Array.from({ length: 7 }, (_, i) => ({ x: rnd(), y: 14 + rnd() * 46, w: 18 + (rnd() * 22 | 0), s: .6 + rnd() * .8 }));
const FLIES = Array.from({ length: 22 }, () => ({ x: rnd(), y: rnd(), p: rnd() * 6.28, s: .5 + rnd() }));
const EMBERS = Array.from({ length: 14 }, () => ({ p: rnd(), x: rnd() * 6 - 3, s: .5 + rnd() }));
const scenes = $$('main > .scene');
let landmarks = [];                       // { x, kind, n }
const KINDS = ['house', 'desk', 'arcade', 'tower', 'flags', 'camp'];
let skyImg = null, skyKey = '';

function resize(){
  const vw = innerWidth, vh = innerHeight;
  W = clamp(Math.round(H * vw / vh), 150, 420);
  canvas.width = W; canvas.height = H;
  scale = Math.max(vw / W, vh / H);
  const cw = W * scale, ch = H * scale;
  Object.assign(canvas.style, { width: cw + 'px', height: ch + 'px', left: (vw - cw) / 2 + 'px', top: (vh - ch) / 2 + 'px', right: 'auto', bottom: 'auto' });
  visX0 = (cw - vw) / 2 / scale; visW = vw / scale;
  charX = Math.round(visX0 + visW * .3);
  ctx.imageSmoothingEnabled = false;
  skyKey = '';
  const max = Math.max(1, document.documentElement.scrollHeight - vh);
  landmarks = scenes.map((s, i) => ({ x: Math.round(clamp(s.offsetTop / max, 0, 1) * WORLD + charX + visW * .42), kind: KINDS[i] || 'flags', n: String(i + 1).padStart(2, '0') }));
}

function drawSky(p){
  const key = p.skyTop.join() + p.skyBot.join() + W;
  if (key !== skyKey){
    skyKey = key;
    const img = ctx.createImageData(W, HORIZON + 4), d = img.data;
    const bands = Array.from({ length: 9 }, (_, i) => mix(p.skyTop, p.skyBot, i / 8));
    for (let y = 0; y < HORIZON + 4; y++){
      const v = Math.pow(y / (HORIZON + 4), 1.25) * 8, b = Math.floor(v), f = v - b;
      for (let x = 0; x < W; x++){
        const c = bands[Math.min(8, b + (f * 16 > BAYER[y & 3][x & 3] ? 1 : 0))], o = (y * W + x) * 4;
        d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = 255;
      }
    }
    skyImg = img;
  }
  ctx.putImageData(skyImg, 0, 0);
}

function drawBodies(p, t, time){
  // stars
  if (p.night > .05){
    for (const s of STARS){
      const a = p.night * (.45 + .55 * Math.sin(time * (1.2 + s.b) + s.p) ** 2);
      ctx.fillStyle = css([255, 248, 220], a);
      ctx.fillRect((s.x * W) | 0, s.y | 0, 1, 1);
      if (s.b > .93){ ctx.fillStyle = css([255, 248, 220], a * .4); ctx.fillRect((s.x * W - 1) | 0, s.y | 0, 3, 1); ctx.fillRect((s.x * W) | 0, (s.y - 1) | 0, 1, 3); }
    }
  }
  // sun: rises left, sets right
  if (t < .7){
    const k = clamp(t / .68, 0, 1);
    const x = Math.round(lerp(visX0 + visW * .12, visX0 + visW * .9, k));
    const y = Math.round(HORIZON + 6 - Math.sin(Math.PI * k) * (HORIZON - 26));
    const warm = Math.abs(k - .5) * 2;
    ctx.fillStyle = css(mix([255, 236, 150], [255, 140, 70], warm), .22); pixDisc(ctx, x, y, 15);
    ctx.fillStyle = css(mix([255, 246, 196], [255, 170, 90], warm)); pixDisc(ctx, x, y, 9);
  }
  // moon
  if (t > .6){
    const k = clamp((t - .6) / .4, 0, 1);
    const x = Math.round(lerp(visX0 + visW * .18, visX0 + visW * .72, k));
    const y = Math.round(HORIZON - 10 - Math.sin(Math.PI * (.2 + k * .6)) * (HORIZON - 40));
    const a = clamp((t - .6) * 6, 0, 1);
    ctx.fillStyle = css([240, 236, 210], a * .12); pixDisc(ctx, x, y, 13);
    ctx.fillStyle = css([242, 238, 214], a); pixDisc(ctx, x, y, 7);
    ctx.fillStyle = css([200, 196, 176], a); ctx.fillRect(x - 3, y - 2, 2, 2); ctx.fillRect(x + 2, y + 2, 2, 1); ctx.fillRect(x - 1, y + 3, 1, 1);
  }
}

function drawClouds(p, cam, time){
  const col = mix([255, 250, 240], p.mid, clamp(p.night * 1.1, 0, .85));
  const shade = mix(col, p.skyTop, .25);
  for (const c of CLOUDS){
    const span = W + 80;
    const x = Math.round(((c.x * span * 3 - cam * .1 + time * c.s * 2.5) % span + span) % span - 40);
    const y = Math.round(c.y);
    ctx.fillStyle = css(shade, .85); ctx.fillRect(x + 2, y + 4, c.w, 3);
    ctx.fillStyle = css(col, .9);
    ctx.fillRect(x, y + 2, c.w, 3); ctx.fillRect(x + 4, y, c.w * .5 | 0, 2); ctx.fillRect(x + (c.w * .45 | 0), y - 2, c.w * .35 | 0, 2);
  }
}

function drawBirds(p, time){
  if (p.night > .3) return;
  ctx.fillStyle = css([30, 30, 50], .8 * (1 - p.night * 3));
  for (let i = 0; i < 4; i++){
    const x = Math.round(((time * 9 + i * 37) % (W + 40)) - 20), y = Math.round(36 + i * 5 + Math.sin(time * 1.3 + i) * 3);
    const up = Math.floor(time * 6 + i) % 2;
    ctx.fillRect(x, y, 1, 1); ctx.fillRect(x - 1, y - up, 1, 1); ctx.fillRect(x + 1, y - up, 1, 1); ctx.fillRect(x - 2, y - 1 + up, 1, 1); ctx.fillRect(x + 2, y - 1 + up, 1, 1);
  }
}

function drawFar(p, cam){
  const top = mix(p.far, [255, 255, 255], .12 * (1 - p.night));
  for (let x = 0; x < W; x++){
    const h = Math.round(HORIZON - 14 - nFar((x + cam * .12) * .011) * 48);
    ctx.fillStyle = css(p.far); ctx.fillRect(x, h, 1, HORIZON + 10 - h);
    ctx.fillStyle = css(top); ctx.fillRect(x, h, 1, 1);
  }
}

function keralaHouse(x, y, p, lit){
  const wall = mix([236, 222, 196], p.mid, .45 + p.night * .4), roof = mix([176, 74, 52], p.mid, .35 + p.night * .45);
  ctx.fillStyle = css(wall); ctx.fillRect(x, y - 7, 13, 7);
  ctx.fillStyle = css(roof);
  for (let i = 0; i < 5; i++) ctx.fillRect(x - 2 + i, y - 8 - i, 17 - i * 2, 1);
  ctx.fillRect(x - 3, y - 8, 19, 1);
  ctx.fillStyle = lit > .2 ? css([255, 206, 110], .5 + lit * .5) : css(mix(wall, [40, 40, 60], .6));
  ctx.fillRect(x + 2, y - 5, 2, 2); ctx.fillRect(x + 9, y - 5, 2, 2);
  ctx.fillStyle = css(mix(roof, [0, 0, 0], .4)); ctx.fillRect(x + 6, y - 4, 2, 4);
}

function drawMid(p, cam){
  const off = cam * .32;
  for (let x = 0; x < W; x++){
    const h = Math.round(HORIZON + 2 - nMid((x + off) * .02) * 20);
    ctx.fillStyle = css(p.mid); ctx.fillRect(x, h, 1, GROUND - h);
  }
  // villages on the hills
  const step = 150, first = Math.floor((off - 40) / step);
  for (let k = first; k < first + Math.ceil(W / step) + 2; k++){
    const r = mulberry32(k * 977 + 3)();
    if (r < .35) continue;
    const wx = k * step + (r * 90 | 0), sx = Math.round(wx - off);
    const gy = Math.round(HORIZON + 2 - nMid(wx * .02) * 20) + 2;
    keralaHouse(sx, gy, p, p.night);
    if (r > .7) keralaHouse(sx + 22, Math.round(HORIZON + 2 - nMid((wx + 22) * .02) * 20) + 2, p, p.night * (r > .85 ? 1 : 0));
  }
}

function palm(x, base, h, lean, p, time){
  const trunk = mix(p.near, [120, 90, 60], .25 * (1 - p.night)), leaf = mix(p.near, [60, 120, 70], .35 * (1 - p.night));
  ctx.fillStyle = css(trunk);
  let tx = x;
  for (let i = 0; i < h; i++){ tx = x + Math.round(lean * (i / h) ** 2 * 8); ctx.fillRect(tx, base - i, 2, 1); }
  const top = base - h, sway = Math.round(Math.sin(time * 1.4 + x) * 1);
  ctx.fillStyle = css(leaf);
  const fronds = [[-1, 0], [1, 0], [-1, 1], [1, 1], [0, -1]];
  for (const [dx, dy] of fronds){
    for (let i = 1; i <= 9; i++){
      const px = tx + dx * i + (dx ? sway : 0), py = top + Math.round(dy * i * .5 + (i * i) / 18) - (dy < 0 ? i : 0);
      ctx.fillRect(px, py, 2, 1);
    }
  }
}

function drawNear(p, cam, time){
  const off = cam * .62, step = 64, first = Math.floor((off - 40) / step);
  for (let k = first; k < first + Math.ceil(W / step) + 2; k++){
    const r = mulberry32(k * 131 + 9)();
    if (r < .3) continue;
    const sx = Math.round(k * step + r * 40 - off);
    palm(sx, GROUND + 1, 26 + (r * 16 | 0), r > .6 ? 1 : -1, p, time);
  }
  // bushes line
  ctx.fillStyle = css(p.near);
  for (let x = 0; x < W; x++){
    const h = Math.round(nGrass((x + off) * .08) * 6);
    ctx.fillRect(x, GROUND - h, 1, h + 1);
  }
}

function drawGround(p, cam){
  ctx.fillStyle = css(p.ground); ctx.fillRect(0, GROUND, W, H - GROUND);
  ctx.fillStyle = css(p.grass); ctx.fillRect(0, GROUND, W, 2);
  const dark = mix(p.ground, [0, 0, 0], .25), light = mix(p.ground, [255, 255, 255], .08);
  for (let x = 0; x < W; x++){
    const wx = Math.round(x + cam);
    if (nGrass(wx * .5) > .62){ ctx.fillStyle = css(p.grass); ctx.fillRect(x, GROUND - 1, 1, 1); }
    const r = (Math.imul(wx, 2654435761) >>> 0) / 4294967296;
    if (r < .06){ ctx.fillStyle = css(dark); ctx.fillRect(x, GROUND + 4 + ((r * 300) | 0) % 20, 1, 1); }
    else if (r > .97){ ctx.fillStyle = css(light); ctx.fillRect(x, GROUND + 6 + ((r * 700) | 0) % 18, 2, 1); }
  }
  // the path the character walks on
  ctx.fillStyle = css(mix(p.ground, [255, 230, 190], .12 * (1 - p.night * .6)));
  ctx.fillRect(0, GROUND + 6, W, 4);
  ctx.fillStyle = css(mix(p.ground, [255, 230, 190], .06));
  for (let x = 0; x < W; x++) if ((Math.round(x + cam) & 7) === 0) ctx.fillRect(x, GROUND + 7, 2, 1);
}

/* ---------- landmarks: one per scene ---------- */
function signpost(x, n, p){
  ctx.fillStyle = css(mix([110, 78, 50], p.ground, .3 + p.night * .4)); ctx.fillRect(x + 6, GROUND - 14, 2, 15);
  ctx.fillStyle = css(mix([196, 150, 96], p.ground, .2 + p.night * .4)); ctx.fillRect(x, GROUND - 20, 14, 9);
  ctx.fillStyle = css(mix([120, 84, 52], p.ground, .3)); ctx.fillRect(x, GROUND - 12, 14, 1);
  pixText(ctx, n, x + 3, GROUND - 18, '#1b120c');
}

const LM = {
  house(x, p, time){
    const wall = mix([240, 226, 200], p.near, .2 + p.night * .55), roof = mix([190, 70, 46], p.near, .15 + p.night * .5);
    ctx.fillStyle = css(wall); ctx.fillRect(x, GROUND - 20, 34, 20);
    ctx.fillStyle = css(roof);
    for (let i = 0; i < 9; i++) ctx.fillRect(x - 4 + i, GROUND - 21 - i, 42 - i * 2, 1);
    ctx.fillStyle = css(mix(roof, [0, 0, 0], .3)); for (let i = 0; i < 42; i += 3) ctx.fillRect(x - 4 + i, GROUND - 21, 1, 1);
    ctx.fillStyle = css([96, 60, 36]); ctx.fillRect(x + 14, GROUND - 12, 6, 12);
    const glow = p.night > .3 || (time % 4 < 3.2);
    ctx.fillStyle = glow && p.night > .3 ? '#ffd27a' : css(mix([120, 170, 200], [20, 20, 40], p.night));
    ctx.fillRect(x + 4, GROUND - 15, 6, 5); ctx.fillRect(x + 24, GROUND - 15, 6, 5);
    ctx.fillStyle = css(wall); ctx.fillRect(x + 6, GROUND - 15, 1, 5); ctx.fillRect(x + 26, GROUND - 15, 1, 5);
    // mailbox: AH
    ctx.fillStyle = css([60, 60, 80]); ctx.fillRect(x + 42, GROUND - 6, 1, 6);
    ctx.fillStyle = '#ff6a3d'; ctx.fillRect(x + 39, GROUND - 12, 9, 7);
    pixText(ctx, 'AH', x + 40, GROUND - 11, '#1a0d08');
  },
  desk(x, p, time){
    ctx.fillStyle = css(mix([120, 84, 52], p.near, .2 + p.night * .4));
    ctx.fillRect(x, GROUND - 12, 28, 2); ctx.fillRect(x + 1, GROUND - 10, 2, 10); ctx.fillRect(x + 25, GROUND - 10, 2, 10);
    ctx.fillStyle = '#20222e'; ctx.fillRect(x + 6, GROUND - 26, 18, 13); ctx.fillRect(x + 13, GROUND - 13, 4, 1);
    ctx.fillStyle = '#0b1a24'; ctx.fillRect(x + 7, GROUND - 25, 16, 11);
    const lines = ['#5ee0ff', '#7ddc6f', '#ffd166', '#ff6a3d'];
    for (let i = 0; i < 4; i++){
      const len = 3 + ((hash('l' + i + Math.floor(time * 2)) % 9));
      ctx.fillStyle = lines[i]; ctx.fillRect(x + 8 + (i % 2) * 2, GROUND - 24 + i * 2, len, 1);
    }
    if (Math.floor(time * 2) % 2) { ctx.fillStyle = '#fff'; ctx.fillRect(x + 8, GROUND - 16, 2, 1); }
    // screen glow on the ground
    ctx.fillStyle = css([94, 224, 255], .08 + p.night * .14); ctx.fillRect(x - 4, GROUND - 30, 38, 30);
    // chair + mug
    ctx.fillStyle = css([40, 40, 60]); ctx.fillRect(x - 8, GROUND - 16, 2, 10); ctx.fillRect(x - 8, GROUND - 7, 8, 2); ctx.fillRect(x - 3, GROUND - 5, 1, 5);
    ctx.fillStyle = '#ff5c8a'; ctx.fillRect(x + 2, GROUND - 15, 3, 3);
  },
  arcade(x, p, time){
    const body = [[255, 92, 138], [94, 224, 255]];
    body.forEach((c, i) => {
      const bx = x + i * 16;
      ctx.fillStyle = css(mix(c, p.near, .25 + p.night * .3)); ctx.fillRect(bx, GROUND - 30, 12, 30);
      ctx.fillStyle = css(mix(c, [0, 0, 0], .45)); ctx.fillRect(bx, GROUND - 30, 12, 3); ctx.fillRect(bx + 1, GROUND - 14, 10, 2);
      ctx.fillStyle = '#05060c'; ctx.fillRect(bx + 2, GROUND - 25, 8, 8);
      const f = Math.floor(time * 3 + i * 2) % 4;
      ctx.fillStyle = ['#ffd166', '#7ddc6f', '#5ee0ff', '#ff6a3d'][f];
      ctx.fillRect(bx + 3 + f, GROUND - 22 + (f % 2), 2, 2);
      ctx.fillStyle = '#fff'; ctx.fillRect(bx + 3, GROUND - 19, 6, 1);
      ctx.fillStyle = '#ffd166'; ctx.fillRect(bx + 3, GROUND - 13, 1, 1); ctx.fillStyle = '#ff6a3d'; ctx.fillRect(bx + 7, GROUND - 13, 2, 1);
      ctx.fillStyle = css(c, .1 + p.night * .1); ctx.fillRect(bx - 3, GROUND - 32, 18, 32);
    });
  },
  tower(x, p, time){
    const steel = css(mix([170, 176, 196], p.near, .3 + p.night * .4));
    ctx.fillStyle = steel;
    for (let i = 0; i < 52; i++){
      const w = Math.round(lerp(14, 2, i / 52));
      ctx.fillRect(x + 7 - (w >> 1), GROUND - i, 1, 1); ctx.fillRect(x + 7 + (w >> 1), GROUND - i, 1, 1);
      if (i % 6 === 0) ctx.fillRect(x + 7 - (w >> 1), GROUND - i, w + 1, 1);
      if (i % 6 === 3) ctx.fillRect(x + 7 - (w >> 2), GROUND - i, (w >> 1) + 1, 1);
    }
    const on = Math.floor(time * 1.6) % 2 === 0;
    ctx.fillStyle = on ? '#ff3b3b' : '#5a1a1a'; ctx.fillRect(x + 6, GROUND - 55, 3, 3);
    // radio waves
    const r = (time * 14) % 22;
    ctx.fillStyle = css([94, 224, 255], .7 * (1 - r / 22));
    for (let a = -0.9; a <= 0.9; a += 0.12){
      ctx.fillRect(Math.round(x + 7 + Math.cos(a) * (6 + r)), Math.round(GROUND - 54 - Math.sin(a) * (3 + r * .5)), 1, 1);
      ctx.fillRect(Math.round(x + 7 - Math.cos(a) * (6 + r)), Math.round(GROUND - 54 - Math.sin(a) * (3 + r * .5)), 1, 1);
    }
    // a little sensor box with an LED
    ctx.fillStyle = '#2a2c48'; ctx.fillRect(x + 18, GROUND - 8, 8, 8);
    ctx.fillStyle = Math.floor(time * 3) % 2 ? '#7ddc6f' : '#1f4a1a'; ctx.fillRect(x + 20, GROUND - 6, 2, 2);
  },
  flags(x, p, time){
    const cols = ['#7ddc6f', '#5ee0ff', '#ffd166'];
    cols.forEach((c, i) => {
      const fx = x + i * 13, h = 26 + i * 6;
      ctx.fillStyle = css(mix([200, 200, 210], p.near, .3 + p.night * .4)); ctx.fillRect(fx, GROUND - h, 1, h);
      ctx.fillStyle = c;
      for (let k = 0; k < 9; k++){
        const wave = Math.round(Math.sin(time * 5 + k * .7 + i) * 1);
        ctx.fillRect(fx + 1 + k, GROUND - h + 1 + wave, 1, 5);
      }
    });
  },
  camp(x, p, time){
    // tent
    const tent = mix([255, 106, 61], p.near, .3 + p.night * .25);
    ctx.fillStyle = css(tent);
    for (let i = 0; i < 16; i++) ctx.fillRect(x + 16 - i, GROUND - 16 + i, i * 2 + 1, 1);
    ctx.fillStyle = css(mix(tent, [0, 0, 0], .5)); for (let i = 4; i < 16; i++) ctx.fillRect(x + 16, GROUND - 16 + i, 1, 1);
    ctx.fillStyle = '#1a0d08'; for (let i = 6; i < 16; i++) ctx.fillRect(x + 16 - ((i - 6) >> 1), GROUND - 16 + i, (i - 6) + 1, 1);
    // fire
    const fx = x + 44;
    ctx.fillStyle = css([255, 160, 60], .07 + p.night * .1); pixDisc(ctx, fx, GROUND - 4, 26);
    ctx.fillStyle = css([255, 180, 80], .1 + p.night * .14); pixDisc(ctx, fx, GROUND - 4, 14);
    ctx.fillStyle = '#5a3a22'; ctx.fillRect(fx - 6, GROUND - 2, 12, 2); ctx.fillStyle = '#3a2416'; ctx.fillRect(fx - 4, GROUND - 3, 8, 1);
    const f = Math.floor(time * 8);
    const flame = [[0, -3, 3, '#ff6a3d'], [-2, -6, 2, '#ff6a3d'], [1, -8, 2, '#ffb347'], [-1, -10, 2, '#ffd166'], [0, -12, 1, '#fff2b0']];
    flame.forEach(([dx, dy, w, c], i) => { ctx.fillStyle = c; ctx.fillRect(fx + dx + ((f + i) % 3 === 0 ? 1 : 0) - (w >> 1), GROUND + dy, w + 1, 3); });
    for (const e of EMBERS){
      const k = (time * .4 * e.s + e.p) % 1;
      ctx.fillStyle = css([255, 200, 90], 1 - k);
      ctx.fillRect(Math.round(fx + e.x + Math.sin(k * 8 + e.p * 6) * 3), Math.round(GROUND - 8 - k * 40), 1, 1);
    }
    // a log to sit on
    ctx.fillStyle = '#6a4428'; ctx.fillRect(fx + 12, GROUND - 3, 12, 3); ctx.fillStyle = '#8a5a34'; ctx.fillRect(fx + 23, GROUND - 3, 1, 3);
  }
};

function drawLandmarks(p, cam, time){
  for (const l of landmarks){
    const sx = Math.round(l.x - cam);
    if (sx < -120 || sx > W + 40) continue;
    signpost(sx - 22, l.n, p);
    LM[l.kind](sx, p, time);
  }
}

function drawFireflies(p, time){
  if (p.night < .4) return;
  for (const f of FLIES){
    const x = Math.round(((f.x * W + Math.sin(time * .5 * f.s + f.p) * 18) % W + W) % W);
    const y = Math.round(GROUND - 6 - f.y * 50 + Math.cos(time * .8 * f.s + f.p) * 5);
    const a = (p.night - .4) * 1.6 * (.4 + .6 * Math.max(0, Math.sin(time * 2 * f.s + f.p)));
    ctx.fillStyle = css([210, 255, 120], a * .25); ctx.fillRect(x - 1, y - 1, 3, 3);
    ctx.fillStyle = css([230, 255, 150], a); ctx.fillRect(x, y, 1, 1);
  }
}

/* ---------- camera + character state ---------- */
let cam = 0, camTarget = 0, face = 0, stride = 0, lastMove = 0, last = performance.now();
const maxScroll = () => Math.max(1, document.documentElement.scrollHeight - innerHeight);
const progress = () => clamp(scrollY / maxScroll(), 0, 1);

function frame(now){
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  const time = reduce ? 0 : now / 1000;
  const t = progress();
  camTarget = t * WORLD;
  const prev = cam;
  cam = reduce ? camTarget : lerp(cam, camTarget, 1 - Math.pow(.0016, dt));
  const v = cam - prev;
  if (Math.abs(v) > .02){ face = v < 0 ? 1 : 0; stride += Math.abs(v) * .22; lastMove = now; }
  const walking = now - lastMove < 120;

  const p = palette(t);
  drawSky(p);
  drawBodies(p, t, time);
  drawClouds(p, cam, time);
  drawBirds(p, time);
  drawFar(p, cam);
  drawMid(p, cam);
  drawNear(p, cam, time);
  drawGround(p, cam);
  drawLandmarks(p, cam, time);

  // the hero of the film
  const fr = walking ? 1 + (Math.floor(stride) % 4) : 0;
  const bob = !walking && Math.floor(time * 2) % 2 ? 1 : 0;
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(charX - 5, GROUND + 7, 11, 2);
  ctx.drawImage(FRAMES[fr][face], charX - 6, GROUND + 8 - 18 + bob - (walking && fr % 2 ? 1 : 0));
  // a lantern glow around him after dark
  if (p.night > .5){ ctx.fillStyle = css([255, 210, 130], (p.night - .5) * .14); pixDisc(ctx, charX, GROUND - 2, 16); }

  drawFireflies(p, time);

  // night grade over everything below the sky line
  if (p.night > 0){ ctx.fillStyle = css([10, 12, 40], p.night * .22); ctx.fillRect(0, HORIZON - 40, W, H); }

  hud(t);
  if (!reduce) raf = requestAnimationFrame(frame);
}
let raf = 0;

/* ---------- HUD: scene label, reel, in-world clock, nav ---------- */
const sceneLabel = $('#sceneLabel'), reelFill = $('#reelFill'), clock = $('#clock');
const navLinks = $$('.chapters a');
let activeIdx = -1;
function currentScene(){
  const y = scrollY + innerHeight * .45;
  let idx = 0; scenes.forEach((s, i) => { if (s.offsetTop <= y) idx = i; });
  return idx;
}
function hud(t){
  reelFill.style.width = `calc(${(t * 100).toFixed(2)}% - 4px)`;
  const mins = Math.round(5.5 * 60 + t * 18 * 60), h24 = Math.floor(mins / 60) % 24, m = mins % 60;
  clock.textContent = `${String(((h24 + 11) % 12) + 1).padStart(2, '0')}:${String(m).padStart(2, '0')} ${h24 < 12 ? 'AM' : 'PM'}`;
  const idx = currentScene();
  if (idx !== activeIdx){
    activeIdx = idx;
    sceneLabel.textContent = `SCENE ${String(idx + 1).padStart(2, '0')} · ${scenes[idx].dataset.name}`;
    navLinks.forEach((a, i) => a.classList.toggle('on', i === idx));
  }
}

/* ---------- keyboard: ← / → jump between scenes ---------- */
addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey || /input|textarea|select/i.test(document.activeElement.tagName)) return;
  if ($('.pm-overlay.open')) return;
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft'){
    const i = clamp(currentScene() + (e.key === 'ArrowRight' ? 1 : -1), 0, scenes.length - 1);
    scenes[i].scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
    e.preventDefault();
  }
});

/* ---------- intro: black → type title → iris open ---------- */
const intro = $('#intro');
let introDone;
const introOver = new Promise(r => { introDone = r; });
(function runIntro(){
  if (reduce || sessionStorage.getItem('ah-intro')){ intro.classList.add('gone'); introDone(); return; }
  sessionStorage.setItem('ah-intro', '1');
  const line = $('#introLine'), text = line.textContent; line.textContent = '';
  let i = 0, ended = false;
  const end = () => {
    if (ended) return; ended = true;
    line.textContent = text; intro.classList.add('open');
    setTimeout(() => { intro.classList.add('gone'); introDone(); }, 1150);
    ['keydown', 'pointerdown', 'wheel', 'touchstart'].forEach(ev => removeEventListener(ev, end));
  };
  ['keydown', 'pointerdown', 'wheel', 'touchstart'].forEach(ev => addEventListener(ev, end, { passive: true }));
  const tick = () => { if (ended) return; line.textContent = text.slice(0, ++i); if (i < text.length) setTimeout(tick, 55); else setTimeout(end, 900); };
  setTimeout(tick, 350);
})();

/* ---------- typewriter for dialog lines ---------- */
function typeOut(el){
  if (reduce || el.dataset.typed) return;
  el.dataset.typed = '1';
  const text = el.dataset.type; el.textContent = ''; el.classList.add('typing');
  el.setAttribute('aria-label', text);
  let i = 0;
  const step = () => { el.textContent = text.slice(0, i += 1); if (i < text.length) setTimeout(step, 22); else el.classList.remove('typing'); };
  step();
}

/* ---------- reveal on scroll ---------- */
const revealables = $$('main > .scene:not(#title) :is(.scene-tag, .scene-title, .panel, .cart, .save-sub, .credits)');
if (!reduce && 'IntersectionObserver' in window){
  revealables.forEach(el => el.classList.add('reveal'));
  const io = new IntersectionObserver(entries => entries.forEach(en => {
    if (!en.isIntersecting) return;
    en.target.classList.add('in');
    $$('[data-type]', en.target).forEach(typeOut);
    io.unobserve(en.target);
  }), { threshold: .12, rootMargin: '0px 0px -6% 0px' });
  revealables.forEach(el => io.observe(el));
}
introOver.then(() => typeOut($('#title .subtitle')));

/* ---------- pixel portrait (from photo.jpg, or a sprite fallback) ---------- */
(function portrait(){
  const c = $('#portrait'); if (!c) return;
  const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
  const fallback = () => {
    for (let y = 0; y < 50; y++){ x.fillStyle = css(mix(hex('#3a2f6e'), hex('#ff8a4c'), y / 50)); x.fillRect(0, y, 40, 1); }
    x.fillStyle = 'rgba(255,240,200,.8)'; [[4, 5], [33, 8], [28, 3], [8, 14], [36, 18]].forEach(([a, b]) => x.fillRect(a, b, 1, 1));
    x.fillStyle = '#ffd166'; pixDisc(x, 31, 12, 4);
    x.fillStyle = '#1b1838'; x.fillRect(0, 42, 40, 8);
    const s = spriteCanvas(TOP.concat(LEGS.stand), false);
    x.drawImage(s, 0, 0, 12, 16, 8, 14, 24, 32);
    x.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 0; y < 50; y += 2) x.fillRect(0, y, 40, 1);
  };
  const img = new Image();
  img.onload = () => {
    const r = Math.max(40 / img.width, 50 / img.height), w = img.width * r, h = img.height * r;
    x.drawImage(img, (40 - w) / 2, (50 - h) / 2 - h * .04, w, h);
    try {                                   // posterize + Bayer dither for a true pixel look
      const d = x.getImageData(0, 0, 40, 50), a = d.data, L = 6;
      for (let i = 0; i < a.length; i += 4){
        const px = (i / 4) % 40, py = (i / 4 / 40) | 0, th = (BAYER[py & 3][px & 3] / 16 - .5) * (255 / L);
        for (let k = 0; k < 3; k++) a[i + k] = clamp(Math.round((a[i + k] + th) / (255 / (L - 1))) * (255 / (L - 1)), 0, 255);
      }
      x.putImageData(d, 0, 0);
    } catch (_) { /* file:// taints the canvas — the downscaled photo is still pixelated */ }
  };
  img.onerror = fallback;
  img.src = 'photo.jpg';
})();

/* ---------- cartridge label screens ---------- */
$$('.cart-screen').forEach(cv => {
  const x = cv.getContext('2d'), title = cv.dataset.title || '?', h = hash(title);
  const A = hex('#' + ['ff6a3d', '5ee0ff', '7ddc6f', 'ffd166', 'ff5c8a', 'a98bff'][h % 6]);
  const B = hex('#' + ['1b1d44', '2a1638', '0f2a2e', '2e1c10', '161a3a'][(h >>> 3) % 5]);
  for (let y = 0; y < 20; y++) for (let i = 0; i < 32; i++){        // dithered sky: deep at the top, glowing at the horizon
    const v = Math.min(y, 14) / 14 * 4, b = Math.floor(v), f = v - b;
    x.fillStyle = css(mix(B, A, .12 + Math.min(4, b + (f * 16 > BAYER[y & 3][i & 3] ? 1 : 0)) / 4 * .62));
    x.fillRect(i, y, 1, 1);
  }
  const rr = mulberry32(h);
  x.fillStyle = css(mix(A, [255, 255, 255], .55)); pixDisc(x, 5 + (h % 22), 4 + ((h >>> 5) % 3), 2);
  x.fillStyle = css(mix(B, [0, 0, 0], .2));                           // unique skyline per cartridge
  for (let i = 0; i < 32; i++) x.fillRect(i, 15 - Math.round(rr() * 1.5 + Math.abs(Math.sin(i * .35 + h)) * 2), 1, 6);
  x.fillStyle = css(mix(B, [0, 0, 0], .55)); x.fillRect(0, 18, 32, 2);
  const words = title.replace(/[^A-Za-z0-9 ]/g, '').split(/\s+/).filter(Boolean);
  const label = (words.length === 1 ? words[0].slice(0, 4) : words.map(w => w[0]).join('').slice(0, 3)).toUpperCase();
  const lx = Math.round((32 - (label.length * 4 - 1)) / 2);
  pixText(x, label, lx + 1, 7, 'rgba(0,0,0,.7)'); pixText(x, label, lx, 6, '#fff');
});

/* ---------- soundtrack: an ambient chiptune made live with WebAudio ---------- */
const soundBtn = $('#soundBtn');
let audio = null;
function startAudio(){
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  const ac = new AC(), master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
  master.gain.linearRampToValueAtTime(.16, ac.currentTime + 1.5);
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.connect(master);
  const lfo = ac.createOscillator(), lfoG = ac.createGain(); lfo.frequency.value = .08; lfoG.gain.value = 420; lfo.connect(lfoG).connect(lp.frequency); lfo.start();
  [110, 164.81, 220].forEach((f, i) => {
    const o = ac.createOscillator(), g = ac.createGain(); o.type = i === 1 ? 'triangle' : 'sawtooth'; o.frequency.value = f; o.detune.value = (i - 1) * 6;
    g.gain.value = .12; o.connect(g).connect(lp); o.start();
  });
  const scale = [440, 493.88, 554.37, 659.25, 739.99, 880];
  const pluck = () => {
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = 'square'; o.frequency.value = scale[(Math.random() * scale.length) | 0] / (Math.random() < .4 ? 2 : 1);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.05, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + .9);
    o.connect(g).connect(master); o.start(t); o.stop(t + 1);
  };
  const timer = setInterval(() => { if (Math.random() < .8) pluck(); }, 700);
  return { ac, master, timer };
}
soundBtn.addEventListener('click', () => {
  const on = soundBtn.getAttribute('aria-pressed') !== 'true';
  soundBtn.setAttribute('aria-pressed', String(on));
  soundBtn.querySelector('span').textContent = on ? 'ON' : 'OFF';
  if (on){
    if (!audio) audio = startAudio();
    else { audio.ac.resume(); audio.master.gain.linearRampToValueAtTime(.16, audio.ac.currentTime + .6); }
  } else if (audio){
    audio.master.gain.linearRampToValueAtTime(0, audio.ac.currentTime + .4);
    setTimeout(() => audio && soundBtn.getAttribute('aria-pressed') === 'false' && audio.ac.suspend(), 500);
  }
});

/* ---------- project popup ---------- */
const overlay = $('#pmOverlay'), pmTitle = $('#pmTitle'), pmAbout = $('#pmAbout'), pmTags = $('#pmTags'), pmActions = $('#pmActions'), pmFounder = $('#pmFounder');
let lastFocus = null;
function openModal(el){
  const d = el.dataset;
  pmTitle.textContent = d.title || '';
  pmAbout.textContent = d.about || '';
  pmTags.innerHTML = ''; $$('.tags i', el).forEach(t => pmTags.appendChild(t.cloneNode(true)));
  if (d.founder){
    pmFounder.hidden = false; pmFounder.innerHTML = '';
    const av = document.createElement('span'); av.className = 'pf-av'; av.textContent = d.founder.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
    const who = document.createElement('div'); const b = document.createElement('b'); b.textContent = d.founder; const sm = document.createElement('small'); sm.textContent = d.founderRole || '';
    who.append(b, sm); pmFounder.append(av, who);
  } else pmFounder.hidden = true;
  pmActions.innerHTML = '';
  if (d.url){
    const a = document.createElement('a'); a.href = d.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = 'PLAY IT LIVE >'; pmActions.append(a);
  } else {
    const n = document.createElement('span'); n.className = 'pm-note'; n.textContent = 'IN DEVELOPMENT — link coming soon'; pmActions.append(n);
  }
  const c = document.createElement('a'); c.href = '#'; c.className = 'ghost'; c.textContent = 'BACK'; c.addEventListener('click', e => { e.preventDefault(); closeModal(); }); pmActions.append(c);
  lastFocus = document.activeElement;
  overlay.classList.add('open'); overlay.setAttribute('aria-hidden', 'false');
  $('#pmClose').focus();
}
function closeModal(){
  overlay.classList.remove('open'); overlay.setAttribute('aria-hidden', 'true');
  if (lastFocus) lastFocus.focus();
}
$$('[data-modal]').forEach(el => el.addEventListener('click', e => { e.preventDefault(); openModal(el); }));
$('#pmClose').addEventListener('click', closeModal);
overlay.addEventListener('click', e => { if (e.target === overlay) closeModal(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && overlay.classList.contains('open')) closeModal(); });

/* ---------- boot ---------- */
resize();
addEventListener('resize', () => { resize(); if (reduce) frame(performance.now()); });
addEventListener('load', resize);
if (reduce){ frame(performance.now()); addEventListener('scroll', () => frame(performance.now()), { passive: true }); }
else {
  raf = requestAnimationFrame(frame);
  document.addEventListener('visibilitychange', () => { cancelAnimationFrame(raf); if (!document.hidden){ last = performance.now(); raf = requestAnimationFrame(frame); } });
}
})();
