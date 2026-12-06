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

/* =========================================================
   THE WORLD — a lit, layered Kerala backwater
   Far layers are rendered per pixel into a buffer (aerial haze,
   slope lighting, Bayer dithering); near objects are drawn on
   top with the same light model, then lights glow additively.
   ========================================================= */
const canvas = $('#world');
const ctx = canvas.getContext('2d', { alpha: false });
const H = 240;                     // world height in pixels
const WT = 152;                    // water top  (far bank line)
const WB = 178;                    // water bottom (near bank)
const PATH = 199, PB = 214;        // laterite path
const FEET = 209;                  // where the hero stands
let W = 420, scale = 1, visX0 = 0, visW = 420, charX = 130;
const WORLD = 2400;                // how far the walk goes over the whole page
const nA = makeNoise(7), nB = makeNoise(23), nC = makeNoise(51), nMist = makeNoise(77);
const rnd = mulberry32(2026);
const h2 = (x, y) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const dith = (a, x, y, steps) => clamp(Math.floor(a * steps + BAYER[y & 3][x & 3] / 16) / steps, 0, 1);
const pk = (r, g, b) => ((255 << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;

/* ---------- light: palette keyframes along the scroll ---------- */
// top/mid/hor = sky gradient · light = key light colour · amb = shadow fill · night = 0..1
const KEYS = [
  { t:0,   top:'#272c63', mid:'#8c5c8e', hor:'#ffb07a', light:'#ffc08a', amb:'#4a4572', night:.25, mist:1 },   // dawn
  { t:.17, top:'#2d6ccf', mid:'#6cb0ee', hor:'#d4ecff', light:'#fff6e4', amb:'#7c8db2', night:0,   mist:.15 }, // morning
  { t:.42, top:'#2860bd', mid:'#68a3df', hor:'#ffe4bc', light:'#ffecc8', amb:'#7884a8', night:0,   mist:0 },   // afternoon
  { t:.62, top:'#38286a', mid:'#b24f78', hor:'#ffa055', light:'#ff9c5c', amb:'#4c3a6c', night:.12, mist:.2 },  // golden hour
  { t:.8,  top:'#111233', mid:'#3a2c66', hor:'#8c4e78', light:'#8f7cba', amb:'#2a2850', night:.7,  mist:.35 }, // dusk
  { t:1,   top:'#03040d', mid:'#0b0f2e', hor:'#1f2754', light:'#90a8dc', amb:'#181b3a', night:1,   mist:.45 }  // moonlit night
].map(k => Object.fromEntries(Object.entries(k).map(([n, v]) => [n, typeof v === 'string' ? hex(v) : v])));
let P = null;                       // current palette
function palette(t){
  let i = 0; while (i < KEYS.length - 2 && t > KEYS[i + 1].t) i++;
  const a = KEYS[i], b = KEYS[i + 1], f = clamp((t - a.t) / (b.t - a.t), 0, 1), out = {};
  for (const k in a) out[k] = typeof a[k] === 'number' ? lerp(a[k], b[k], f) : mix(a[k], b[k], f);
  return out;
}
const _o = [0, 0, 0];
function shade(base, k, hz = 0){            // base material lit by key/ambient light, then hazed toward the horizon
  const L = P.light, A = P.amb, Hz = P.hor;
  for (let i = 0; i < 3; i++){ const v = base[i] * (A[i] + (L[i] - A[i]) * k) / 255; _o[i] = v + (Hz[i] - v) * hz; }
  return _o;
}
const lit  = (base, k, hz) => { const c = shade(base, k, hz); return `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`; };
const litP = (base, k, hz) => { const c = shade(base, k, hz); return pk(c[0], c[1], c[2]); };

/* materials (daylight albedo) */
const M = {
  rangeA:hex('#6d8aa0'), rangeB:hex('#4a7a5e'), canopy:hex('#3a7236'), bank:hex('#2f5a2a'),
  grass:hex('#5c9a38'), grassDk:hex('#3f7a2a'), mud:hex('#4a3a2a'), laterite:hex('#b85d3c'), stone:hex('#cfc2a8'),
  trunk:hex('#8a6a4c'), frond:hex('#3f8a34'), frondHi:hex('#7cc04a'), coconut:hex('#7a5a2a'),
  banana:hex('#6fb83e'), concrete:hex('#a9a9a2'), wire:hex('#2a2a2e'),
  wall:hex('#efe2c6'), tile:hex('#b8492c'), wood:hex('#6a4024'), woodLt:hex('#9a6a40'), brass:hex('#d8a640'),
  straw:hex('#c9a35a'), hull:hex('#4a2c1a'), metal:hex('#8c96a0'), steel:hex('#b8bcc8'),
  hoodie:hex('#ff6a3d'), jeans:hex('#3b5aa8'), skin:hex('#c98a5e'), hair:hex('#2a1c14'), shoe:hex('#26262e'), sole:hex('#e8e4dc'),
  pack:hex('#2c5a6a'), tent:hex('#e86a3a'), white:hex('#ffffff')
};

/* ---------- static scene data ---------- */
const STARS = Array.from({ length: 140 }, () => ({ x: rnd(), y: rnd() * (WT - 30), p: rnd() * 6.28, b: rnd() }));
const FLIES = Array.from({ length: 26 }, () => ({ x: rnd(), y: rnd(), p: rnd() * 6.28, s: .5 + rnd() }));
const EMBERS = Array.from({ length: 18 }, () => ({ p: rnd(), x: rnd() * 8 - 4, s: .5 + rnd() }));
const CLOUDS = Array.from({ length: 9 }, (_, i) => makeCloud(mulberry32(400 + i), i));
function makeCloud(r, i){
  const w = 40 + (r() * 60 | 0), h = 14 + (r() * 12 | 0), mask = new Uint8Array(w * h);
  const n = 3 + (r() * 4 | 0), blobs = [{ cx: w / 2, cy: h - 4, rx: w / 2 - 1, ry: 3.5 }];
  for (let k = 0; k < n; k++) blobs.push({ cx: w * (.18 + .64 * k / Math.max(1, n - 1)) + (r() - .5) * 8, cy: h - 5 - r() * h * .4, rx: 6 + r() * w * .17, ry: 4 + r() * h * .34 });
  const inside = (x, y) => y >= 0 && blobs.some(b => ((x - b.cx) / b.rx) ** 2 + ((y - b.cy) / b.ry) ** 2 <= 1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++){
    if (!inside(x, y)) continue;
    const v = y / h;
    mask[y * w + x] = !inside(x, y - 1) ? 4 : !inside(x, y - 3) ? 3 : v > .74 ? 1 : v > .52 ? (BAYER[y & 3][x & 3] > 7 ? 1 : 2) : 2;
  }
  return { w, h, mask, x: r() * 1400, y: 8 + r() * 70, s: .4 + r() * .8, far: .03 + i * .006 };
}

/* ---------- sizing ---------- */
const scenes = $$('main > .scene');
let landmarks = [];
const KINDS = ['house', 'shed', 'arcade', 'tower', 'board', 'camp'];
let img, buf, gImg, gBuf, skyCache = null, skyKey = '', terr = null, terrKey = '', groundKey = '';
function resize(){
  const vw = innerWidth, vh = innerHeight;
  W = clamp(Math.round(H * vw / vh), 210, 560);
  canvas.width = W; canvas.height = H;
  scale = Math.max(vw / W, vh / H);
  const cw = W * scale, ch = H * scale;
  Object.assign(canvas.style, { width: cw + 'px', height: ch + 'px', left: (vw - cw) / 2 + 'px', top: (vh - ch) / 2 + 'px', right: 'auto', bottom: 'auto' });
  visX0 = (cw - vw) / 2 / scale; visW = vw / scale;
  charX = Math.round(visX0 + visW * .3);
  ctx.imageSmoothingEnabled = false;
  img = ctx.createImageData(W, WT); buf = new Uint32Array(img.data.buffer);
  gImg = ctx.createImageData(W, H - WB); gBuf = new Uint32Array(gImg.data.buffer);
  terr = new Uint32Array(W * WT);
  skyKey = terrKey = groundKey = '';
  const max = Math.max(1, document.documentElement.scrollHeight - vh);
  landmarks = scenes.map((s, i) => ({ x: Math.round(clamp(s.offsetTop / max, 0, 1) * WORLD + charX + visW * .42), kind: KINDS[i] || 'board', n: String(i + 1).padStart(2, '0') }));
}

/* ---------- far layers: one pixel buffer ---------- */
let lightX = 0;
function blend(i, r, g, b, a){
  const v = buf[i], R = v & 255, G = v >>> 8 & 255, B = v >>> 16 & 255;
  buf[i] = pk(R + (r - R) * a, G + (g - G) * a, B + (b - B) * a);
}
function renderSky(key){
  if (key === skyKey) { buf.set(skyCache); return; }
  skyKey = key;
  const bands = [];
  for (let i = 0; i < 16; i++){ const v = i / 15, c = v < .55 ? mix(P.top, P.mid, v / .55) : mix(P.mid, P.hor, (v - .55) / .45); bands.push(pk(c[0], c[1], c[2])); }
  for (let y = 0; y < WT; y++){
    const v = clamp(y / (WT - 10), 0, 1) * 15, b = Math.floor(v), f = v - b;
    for (let x = 0; x < W; x++) buf[y * W + x] = bands[Math.min(15, b + (f * 16 > BAYER[y & 3][x & 3] ? 1 : 0))];
  }
  skyCache = buf.slice();
}
function renderBodies(t, time){
  if (P.night > .05) for (const s of STARS){
    const x = (s.x * W) | 0, y = s.y | 0, a = P.night * (.35 + .65 * Math.sin(time * (1 + s.b) + s.p) ** 2) * clamp(1 - y / (WT - 20), .2, 1);
    blend(y * W + x, 255, 248, 225, a);
    if (s.b > .95 && x > 0 && x < W - 1 && y > 0){ for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) blend((y + dy) * W + x + dx, 255, 248, 225, a * .45); }
  }
  // sun — rises left, sets right
  let sun = null, moon = null;
  if (t < .69){
    const k = clamp(t / .67, 0, 1);
    sun = { x: Math.round(visX0 + visW * (.08 + .84 * k)), y: Math.round(WT + 8 - Math.sin(Math.PI * k) * (WT - 30)), warm: Math.abs(k - .5) * 2 };
  }
  if (t > .6){
    const k = clamp((t - .6) / .4, 0, 1);
    moon = { x: Math.round(visX0 + visW * (.15 + .6 * k)), y: Math.round(WT - 14 - Math.sin(Math.PI * (.25 + k * .55)) * (WT - 50)), a: clamp((t - .6) * 7, 0, 1) };
  }
  lightX = sun ? sun.x : moon ? moon.x : W / 2;
  const disc = (o, R, glowR, core, rim, glow, glowA, shadeFn) => {
    for (let dy = -glowR; dy <= glowR; dy++){
      const y = o.y + dy; if (y < 0 || y >= WT) continue;
      for (let dx = -glowR; dx <= glowR; dx++){
        const x = o.x + dx; if (x < 0 || x >= W) continue;
        const d = Math.sqrt(dx * dx + dy * dy), i = y * W + x;
        if (d <= R){ const c = shadeFn ? shadeFn(dx, dy, d) : d > R - 1.2 ? rim : core; blend(i, c[0], c[1], c[2], o.a ?? 1); }
        else if (d < glowR){ const a = dith((1 - d / glowR) ** 2 * glowA * (o.a ?? 1), x, y, 7); if (a > 0) blend(i, glow[0], glow[1], glow[2], a); }
      }
    }
  };
  if (sun){
    const core = mix([255, 252, 228], [255, 196, 120], sun.warm), rim = mix([255, 236, 180], [255, 150, 80], sun.warm);
    disc(sun, 9, 42, core, rim, mix([255, 240, 200], [255, 150, 90], sun.warm), .62);
  }
  if (moon){
    const lightC = [240, 236, 214], darkC = mix(P.top, [120, 124, 150], .35);
    disc(moon, 8, 30, null, null, [200, 210, 255], .32, (dx, dy) => {
      if ((dx - 5) ** 2 + (dy + 1) ** 2 < 70) return darkC;                         // waxing gibbous terminator
      const crater = h2(dx + 40, dy + 40) < .14 && dx * dx + dy * dy < 40;
      return crater ? [196, 192, 172] : lightC;
    });
  }
  return { sun, moon };
}
function renderClouds(cam, time){
  const night = P.night;
  const cols = [null, shade([196, 200, 224], .32, .22).map(v => v | 0), shade([236, 238, 248], .66, .18).map(v => v | 0), shade([255, 255, 255], .9, .1).map(v => v | 0), shade([255, 255, 255], 1.06, .04).map(v => clamp(v | 0, 0, 255))];
  const alpha = 1 - night * .35;
  for (const c of CLOUDS){
    const span = W + c.w + 40;
    const sx = Math.round(((c.x - cam * c.far + time * c.s * 1.6) % span + span) % span - c.w - 20), sy = Math.round(c.y);
    for (let y = 0; y < c.h; y++){
      const Y = sy + y; if (Y < 0 || Y >= WT) continue;
      for (let x = 0; x < c.w; x++){
        const X = sx + x, m = c.mask[y * c.w + x]; if (!m || X < 0 || X >= W) continue;
        const col = cols[m]; blend(Y * W + X, col[0], col[1], col[2], alpha);
      }
    }
  }
}
const hA = new Float32Array(600), hB = new Float32Array(600), hC = new Float32Array(600);
function renderTerrain(cam, key){
  if (key !== terrKey){
    terrKey = key; terr.fill(0);
    const oA = Math.round(cam * .05), oB = Math.round(cam * .12), oC = Math.round(cam * .26);
    for (let x = -1; x <= W; x++){
      const j = x + 1;
      hA[j] = WT - 22 - nA((x + oA) * .0065) * 62;
      hB[j] = WT - 10 - nB((x + oB) * .011) * 40;
      const wc = x + oC, lx = ((wc % 9) + 9) % 9;
      hC[j] = WT - 7 - nC(wc * .02) * 18 - Math.round(Math.sqrt(Math.max(0, 1 - ((lx - 4) / 4.5) ** 2)) * 3);
    }
    for (let x = 0; x < W; x++){
      const j = x + 1, Ld = clamp((lightX - x) / (W * .55), -1, 1);
      const wa = x + oA, wb = x + oB, wc = x + oC, lx = ((wc % 9) + 9) % 9;
      const sA = (hA[j + 1] - hA[j - 1]) * .5, sB = (hB[j + 1] - hB[j - 1]) * .5;
      for (let y = Math.max(0, Math.floor(Math.min(hA[j], hB[j], hC[j]))); y < WT; y++){
        let c;
        if (y >= hC[j]){                     // tree canopy along the shore
          const d = y - hC[j];
          let k = .48 + (Ld > 0 ? lx / 9 : 1 - lx / 9) * .28 * Math.abs(Ld) + (d < 2 ? .22 : 0) - d / 28 * .2;
          const tex = h2(wc >> 1, (y + (wc >> 2 & 1)) >> 1); if (tex < .26) k -= .14; else if (tex > .9) k += .1;
          c = litP(M.canopy, k, dith(.08 + d / 30 * .16, x, y, 8));
        } else if (y >= hB[j]){              // forested ridge
          const d = y - hB[j];
          let k = .6 + clamp(sB * Ld * .5, -.3, .35) + (d < 1 ? .14 : 0);
          const tex = h2(wb >> 1, (y + (wb >> 1 & 1)) >> 1); if (tex < .3) k -= .12; else if (tex > .86) k += .08;
          c = litP(M.rangeB, k, dith(.3 + d / (WT - hB[j] + 1) * .3, x, y, 10));
        } else if (y >= hA[j]){              // Western Ghats, far and blue
          const d = y - hA[j];
          let k = .62 + clamp(sA * Ld * .45, -.32, .35) + (d < 1 ? .12 : 0);
          if (h2(wa >> 1, y >> 1) < .12) k -= .08;
          c = litP(M.rangeA, k, dith(.5 + d / (WT - hA[j] + 1) * .3, x, y, 10));
        } else continue;
        terr[y * W + x] = c;
      }
    }
  }
  for (let i = 0; i < terr.length; i++) if (terr[i]) buf[i] = terr[i];
}

/* ---------- ground: paddy bank, laterite path, foreground ---------- */
function renderGround(cam, key){
  if (key !== groundKey){
    groundKey = key;
    const o = Math.round(cam);
    for (let y = WB; y < H; y++) for (let x = 0; x < W; x++){
      const wx = x + o, i = (y - WB) * W + x;
      let c;
      const edge = y >= PATH - 2 && y <= PATH ? h2(wx, y) < (y - (PATH - 3)) / 3 : y > PATH;
      const edgeB = y >= PB - 1 && y <= PB + 1 ? h2(wx + 9, y) > (y - (PB - 2)) / 3 : y < PB;
      if (y === WB) c = litP(M.mud, .45, .05);
      else if (y === WB + 1) c = litP(M.grass, 1, .05);
      else if (!edge){                      // paddy rows receding to the water
        const rv = Math.sqrt(y - WB) * 2.7, f = rv % 1;
        let k = f < .24 ? .5 : .8;
        if (h2(wx, y) < .2) k += .12; if (h2(wx >> 1, y >> 1) < .1) k -= .14;
        c = litP(f < .24 ? M.grassDk : M.grass, k, (1 - (y - WB) / (PATH - WB)) * .1);
      } else if (edgeB){                    // the red laterite path
        let k = .74 + (h2(wx >> 2, y >> 1) - .5) * .12;
        if (y === PATH + 4 || y === PB - 5) k -= .1;
        const r = h2(wx, y);
        if (r < .05) k -= .2;
        c = r > .965 ? litP(M.stone, .9) : litP(M.laterite, k);
      } else {                               // foreground grass in shade
        let k = .52 - (y - PB) / (H - PB) * .16;
        if (h2(wx, y) < .24) k += .14; if (h2(wx, y >> 2) < .12) k -= .14;
        c = litP(M.grassDk, k);
      }
      gBuf[i] = c;
    }
  }
  ctx.putImageData(gImg, 0, WB);
}

/* ---------- drawing helpers ---------- */
const R = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };
let lights = [];
const addLight = (x, y, r, col, a) => lights.push({ x, y, r, col, a });
function drawLights(){
  ctx.globalCompositeOperation = 'lighter';
  for (const l of lights){
    if (l.a <= .01) continue;
    for (let i = 4; i >= 1; i--){ ctx.fillStyle = css(l.col, l.a * .09); pixDisc(ctx, Math.round(l.x), Math.round(l.y), Math.round(l.r * i / 4)); }
  }
  ctx.globalCompositeOperation = 'source-over';
}
const sideK = (x, lit = .95, dark = .5) => (lightX > x ? [dark, lit] : [lit, dark]);   // [left, right] face light

/* ---------- far bank: tiny palms, houses, Chinese fishing nets ---------- */
function drawFarBank(cam, time){
  const o = Math.round(cam * .4), hz = .22;
  R(0, WT - 2, W, 2, lit(M.bank, .5, hz));
  const step = 26, first = Math.floor((o - 30) / step);
  for (let k = first; k < first + Math.ceil(W / step) + 3; k++){
    const r = h2(k, 77), sx = k * step + Math.round(r * 18) - o;
    if (r < .62){                       // small coconut palm
      const hgt = 9 + Math.round(r * 14), lean = r > .3 ? 1 : -1;
      ctx.fillStyle = lit(M.trunk, .45, hz + .1);
      for (let i = 0; i < hgt; i++) ctx.fillRect(sx + Math.round(lean * (i / hgt) ** 2 * 3), WT - 2 - i, 1, 1);
      const cx = sx + lean * 3, cy = WT - 2 - hgt;
      ctx.fillStyle = lit(M.frond, .5, hz);
      for (const [dx, dy] of [[-3, 1], [-2, 0], [-1, -1], [1, -1], [2, 0], [3, 1], [-4, 2], [4, 2], [0, -1]]) ctx.fillRect(cx + dx, cy + dy, 1, 1);
    } else if (r > .86){                            // cheena vala — Chinese fishing net
      const c = lit(M.wood, .4, hz + .05); ctx.fillStyle = c;
      for (let i = 0; i < 18; i++) ctx.fillRect(sx + i, WT - 2 - Math.round(i * .8), 1, 1);
      for (let i = 0; i < 12; i++) ctx.fillRect(sx + 6 + i, WT - 2 - Math.round(i * 1.2), 1, 1);
      const ax = sx + 18, ay = WT - 17, dip = Math.round(Math.sin(time * .5 + k) * 2);
      ctx.fillStyle = css(shade(M.wire, .5, hz).map(v => v | 0), .7);
      for (const ex of [-6, 6]) for (let i = 0; i <= 8; i++) ctx.fillRect(ax + Math.round(ex * i / 8), ay + Math.round(i * (6 + dip) / 8), 1, 1);
      for (let i = -6; i <= 6; i += 2) ctx.fillRect(ax + i, ay + 6 + dip, 1, 1);
    }
  }
}

/* ---------- water: true reflection of everything above it ---------- */
function drawWater(time, bodies){
  for (let y = WT; y < WB; y++){
    const d = y - WT, src = WT - 1 - Math.floor(d * 1.7);
    if (src < 0) break;
    const dx = Math.round(Math.sin(time * 1.3 + y * .8) * (.6 + d * .07));
    ctx.drawImage(canvas, 0, src, W, 1, dx, y, W, 1);
  }
  for (let y = WT; y < WB; y++){        // body colour: deeper = darker teal
    const d = (y - WT) / (WB - WT);
    ctx.fillStyle = css(shade([24, 70, 84], .6).map(v => v | 0), .28 + d * .3); ctx.fillRect(0, y, W, 1);
  }
  const glint = shade([255, 255, 255], 1.05).map(v => clamp(v | 0, 0, 255));
  for (let y = WT + 1; y < WB; y += 2){ // ripples
    const off = time * 6 * (y & 2 ? 1 : -1);
    for (let x = 0; x < W; x += 3) if (nMist((x + off) * .09 + y * 3.1) > .74){ ctx.fillStyle = css(glint, .18); ctx.fillRect(x, y, 3 + (y - WT) / 6 | 0, 1); }
  }
  const src = bodies.sun || bodies.moon;            // sun/moon glitter path
  if (src){
    const col = bodies.sun ? [255, 226, 160] : [220, 228, 255], a = bodies.sun ? .7 : .45 * (bodies.moon.a);
    for (let y = WT + 1; y < WB; y++){
      const w = 2 + (y - WT) * .5;
      for (let i = 0; i < 3; i++){
        const jit = Math.round((nMist(y * 1.7 + time * 1.5 + i * 9) - .5) * w * 2.4);
        if ((y + i + Math.floor(time * 4)) % 3 === 0) continue;
        ctx.fillStyle = css(col, a); ctx.fillRect(src.x + jit, y, 1 + (i === 1), 1);
      }
    }
  }
  R(0, WB - 1, W, 1, css(shade([255, 255, 255], .9).map(v => clamp(v | 0, 0, 255)), .25));
}
const boatCv = document.createElement('canvas'); boatCv.width = 52; boatCv.height = 20;
function drawBoat(cam, time){
  const span = W + 140, bx = Math.round(((900 - cam * .45 + time * 3) % span + span) % span - 70), by = WT + 2;
  const b = boatCv.getContext('2d'); b.clearRect(0, 0, 52, 20);
  const BR = (x, y, w, h, c) => { b.fillStyle = c; b.fillRect(x, y, w, h); };
  // thatched arched roof
  for (let x = 8; x < 44; x++){
    const t = (x - 8) / 36, top = 4 - Math.round(Math.sin(t * Math.PI) * 3);
    for (let y = top; y < 11; y++){
      const k = (y === top ? 1 : y < top + 2 ? .85 : .62) - ((x & 1) && y > top ? .08 : 0);
      BR(x, y, 1, 1, lit(M.straw, k, .05));
    }
  }
  // windows / openings
  for (let x = 11; x < 41; x += 5) BR(x, 8, 3, 3, P.night > .35 ? '#ffcf73' : lit(M.hull, .3));
  // hull curving up at both ends
  for (let x = 1; x < 51; x++){
    const e = Math.min(x - 1, 50 - x), lift = e < 7 ? Math.round((7 - e) ** 1.4 / 3) : 0;
    BR(x, 11 - lift, 1, 1, lit(M.woodLt, .9, .05));
    BR(x, 12 - lift, 1, 3 + (lift ? 0 : 1), lit(M.hull, .55, .05));
  }
  BR(46, 6, 1, 6, lit(M.wood, .5));            // the boatman's pole
  ctx.drawImage(boatCv, bx, by);
  ctx.save(); ctx.globalAlpha = .28; ctx.translate(bx, by + 30); ctx.scale(1, -1); ctx.drawImage(boatCv, 0, 0); ctx.restore();
  if (P.night > .35) for (let x = 12; x < 41; x += 5) addLight(bx + x + 1, by + 9, 6, [255, 190, 100], P.night * .6);
}

/* ---------- near layers ---------- */
function coconutPalm(x, base, h, lean, seed, time){
  const [kl, kr] = sideK(x, 1, .42), pts = [];
  for (let i = 0; i < h; i++){ const t = i / h; pts.push(x + Math.round(lean * t * t * h * .32)); }
  for (let i = 0; i < h; i++){
    const ring = i % 4 === 0, px = pts[i], w = i < 4 ? 4 : 3;
    R(px, base - i, 1, 1, lit(M.trunk, ring ? kl * .7 : kl));
    R(px + 1, base - i, w - 2, 1, lit(M.trunk, ring ? .5 : .72));
    R(px + w - 1, base - i, 1, 1, lit(M.trunk, ring ? kr * .7 : kr));
  }
  const cx = pts[h - 1] + 1, cy = base - h;
  R(cx - 2, cy + 1, 2, 2, lit(M.coconut, .7)); R(cx + 1, cy + 2, 2, 2, lit(M.coconut, .55)); R(cx - 1, cy + 3, 2, 2, lit(M.coconut, .45));
  const sway = Math.sin(time * 1.1 + seed) * .06;
  for (let f = 0; f < 9; f++){
    const a = Math.PI * (f / 8) + (f % 2 ? .12 : -.08) + sway, L = 13 + ((seed * 7 + f * 3) % 6), droop = .9 + (f % 3) * .15;
    const side = Math.cos(a) > 0 ? kr : kl;
    for (let s = 1; s <= L; s++){
      const t = s / L, fx = Math.round(cx + Math.cos(a) * s), fy = Math.round(cy - Math.sin(a) * s * .55 + droop * t * t * L * .8);
      R(fx, fy, 1, 1, lit(M.frond, side * .8));
      if (t < .92){
        R(fx, fy - 1, 1, 1, lit(M.frondHi, side * .9));
        if (s % 2 === 0) R(fx, fy + 1, 1, 1 + (t < .55), lit(M.frond, side * .55));
      }
    }
  }
}
function banana(x, base, seed, time){
  const [kl, kr] = sideK(x, 1, .45);
  R(x, base - 12, 2, 12, lit(M.banana, .55)); R(x + 1, base - 12, 1, 12, lit(M.banana, kr * .7));
  for (let f = 0; f < 5; f++){
    const dir = f % 2 ? 1 : -1, L = 9 + (f * 3 + seed) % 5, ox = x + (dir > 0 ? 2 : -1), oy = base - 11 + (f >> 1);
    const sway = Math.round(Math.sin(time * 1.6 + f + seed) * .6);
    for (let s = 0; s < L; s++){
      const t = s / L, lx = ox + dir * s, ly = oy - Math.round(Math.sin(t * Math.PI * .8) * 6) + Math.round(t * t * 6) + sway;
      const k = dir > 0 ? kr : kl;
      R(lx, ly, 1, 1, lit(M.banana, k * .95));
      if ((s + seed) % 5 !== 0) R(lx, ly + 1, 1, 2 - (t > .7), lit(M.banana, k * .62));
    }
  }
}
function drawNear(cam, time){
  // electric poles + sagging wires + street lamps (parallax .78)
  const po = Math.round(cam * .78), pstep = 150, pfirst = Math.floor((po - 40) / pstep);
  const tops = [];
  for (let k = pfirst; k < pfirst + Math.ceil(W / pstep) + 3; k++){
    const x = k * pstep - po + 30, top = PATH - 62;
    tops.push({ x, top, k });
  }
  ctx.fillStyle = lit(M.wire, .6);
  for (let i = 0; i < tops.length - 1; i++){
    const a = tops[i], b = tops[i + 1];
    for (const off of [3, 7]) for (let x = a.x + 1; x <= b.x; x++){
      const t = (x - a.x) / (b.x - a.x); ctx.fillRect(x, a.top + off + Math.round(9 * 4 * t * (1 - t)), 1, 1);
    }
  }
  for (const { x, top, k } of tops){
    const [kl, kr] = sideK(x, .95, .45);
    R(x, top, 1, PATH - 1 - top, lit(M.concrete, kl)); R(x + 1, top, 1, PATH - 1 - top, lit(M.concrete, kr));
    R(x - 6, top + 3, 14, 1, lit(M.concrete, .7)); R(x - 6, top + 7, 14, 1, lit(M.concrete, .6));
    for (const ix of [-5, 6]) R(x + ix, top + 2, 1, 1, lit(M.white, .9));
    if (h2(k, 5) > .35){                // street lamp
      R(x + 2, top + 16, 6, 1, lit(M.concrete, .7)); R(x + 6, top + 17, 3, 2, lit(M.metal, .6));
      if (P.night > .3){
        R(x + 6, top + 19, 3, 1, '#fff2c0');
        addLight(x + 7, top + 19, 12, [255, 214, 140], P.night);
        ctx.globalCompositeOperation = 'lighter';
        for (let y = top + 20; y < PATH + 8; y++){ const w = (y - top - 20) * .45 + 2; ctx.fillStyle = css([255, 200, 120], P.night * .035); ctx.fillRect(Math.round(x + 7 - w), y, Math.round(w * 2), 1); }
        ctx.globalCompositeOperation = 'source-over';
      }
    }
  }
  // coconut palms (parallax .88)
  const o = Math.round(cam * .88), step = 58, first = Math.floor((o - 60) / step);
  for (let k = first; k < first + Math.ceil(W / step) + 3; k++){
    const r = h2(k, 13); if (r < .32) continue;
    const sx = k * step + Math.round(r * 36) - o;
    coconutPalm(sx, PATH - 1, 40 + Math.round(r * 26), r > .66 ? 1 : -1, k & 7, time);
  }
  // bananas + egrets (parallax .95)
  const ob = Math.round(cam * .95), bstep = 90, bfirst = Math.floor((ob - 40) / bstep);
  for (let k = bfirst; k < bfirst + Math.ceil(W / bstep) + 3; k++){
    const r = h2(k, 31), sx = k * bstep + Math.round(r * 50) - ob;
    if (r > .45) banana(sx, PATH - 1, k & 7, time);
    else if (r < .18 && P.night < .5){   // a white egret in the paddy
      const ex = sx + 20, ey = WB + 9 + (k & 3), peck = Math.floor(time * .7 + k) % 4 === 0;
      R(ex, ey, 4, 2, lit(M.white, 1)); R(ex, ey + 1, 4, 1, lit(M.white, .7));
      R(ex + 3, ey - 2 + (peck ? 2 : 0), 1, 2, lit(M.white, .95)); R(ex + 4, ey - 2 + (peck ? 3 : 0), 2, 1, '#e8b030');
      R(ex + 1, ey + 2, 1, 3, lit([60, 60, 60], .6)); R(ex + 2, ey + 2, 1, 3, lit([60, 60, 60], .5));
    }
  }
}
function drawForeground(cam, time){
  const o = Math.round(cam * 1.25);
  for (let x = -4; x < W + 4; x += 2){
    const wx = x + o, r = h2(wx >> 1, 3); if (r < .45) continue;
    const hgt = 5 + Math.round(r * 13), sway = Math.sin(time * 1.4 + wx * .1) * 2;
    ctx.fillStyle = lit(M.grassDk, .22 + r * .12);
    for (let i = 0; i < hgt; i++) ctx.fillRect(x + Math.round(sway * (i / hgt) ** 2), H - i, 1 + (i < hgt * .4), 1);
  }
}

/* ---------- landmarks: one per scene ---------- */
function signpost(x, n){
  const B = PATH + 1;
  R(x + 6, B - 16, 2, 16, lit(M.wood, .55));
  R(x, B - 23, 15, 9, lit(M.woodLt, .85)); R(x, B - 15, 15, 1, lit(M.wood, .5)); R(x, B - 23, 15, 1, lit(M.woodLt, 1.05));
  pixText(ctx, n, x + 4, B - 21, '#2a1608');
}
const LM = {
  house(x, time){                         // Kerala tharavad with a tiled two-tier roof
    const B = PATH, [kl, kr] = sideK(x + 30), N = P.night;
    R(x - 2, B - 4, 70, 4, lit(M.laterite, .7)); for (let i = 0; i < 70; i += 5) R(x - 2 + i, B - 3 + (i % 10 ? 0 : 1), 1, 1, lit(M.laterite, .5));
    R(x + 3, B - 4, 8, 1, lit(M.stone, .8)); R(x + 30, B - 4, 8, 1, lit(M.stone, .8));
    R(x + 2, B - 26, 62, 22, lit(M.wall, .9));
    R(x + 2, B - 26, 62, 4, lit(M.wall, .45));                          // eave shadow
    R(lightX > x + 30 ? x + 2 : x + 61, B - 26, 3, 22, lit(M.wall, .55));
    for (const px of [6, 20, 44, 58]) { R(x + px, B - 22, 2, 18, lit(M.wood, .75)); R(x + px + (lightX > x ? 1 : 0), B - 22, 1, 18, lit(M.wood, .45)); }
    R(x + 29, B - 19, 9, 15, lit(M.wood, .7)); R(x + 33, B - 19, 1, 15, lit(M.wood, .4)); R(x + 28, B - 20, 11, 1, lit(M.woodLt, .8));
    for (const wx of [11, 47]){
      const on = N > .3;
      R(wx + x, B - 18, 8, 7, on ? '#ffc864' : lit([40, 34, 40], .6));
      for (let i = 1; i < 8; i += 2) R(wx + x + i, B - 18, 1, 7, lit(M.wood, .5));
      R(wx + x - 1, B - 19, 10, 1, lit(M.wood, .6)); R(wx + x - 1, B - 11, 10, 1, lit(M.wood, .6));
      if (on) addLight(wx + x + 4, B - 14, 12, [255, 180, 90], N * .9);
    }
    // lower roof tier
    for (let i = 0; i < 10; i++){
      const y = B - 27 - i, x0 = x - 8 + i * 1.6 | 0, x1 = x + 74 - i * 1.6 | 0;
      for (let xx = x0; xx < x1; xx++){
        const t = (xx - x0) / (x1 - x0), k = (t < .5 ? kl : kr) * (i % 2 ? .78 : .92) - ((xx + i) % 4 === 0 ? .1 : 0);
        R(xx, y, 1, 1, lit(M.tile, k));
      }
    }
    R(x - 8, B - 27, 82, 1, lit(M.tile, .45));
    // upper gable tier
    for (let i = 0; i < 12; i++){
      const y = B - 37 - i, x0 = x + 10 + i * 1.4 | 0, x1 = x + 56 - i * 1.4 | 0;
      for (let xx = x0; xx < x1; xx++){
        const t = (xx - x0) / (x1 - x0), k = (t < .5 ? kl : kr) * (i % 2 ? .78 : .95) - ((xx + i) % 4 === 0 ? .1 : 0);
        R(xx, y, 1, 1, lit(M.tile, k));
      }
    }
    R(x + 22, B - 46, 22, 9, lit(M.wood, .55));                          // carved wooden gable
    for (let i = 0; i < 22; i += 3) R(x + 22 + i, B - 45, 1, 7, lit(M.woodLt, .8));
    R(x + 20, B - 49, 26, 1, lit(M.tile, .4));
    R(x + 31, B - 52, 4, 3, lit(M.brass, 1));                           // ridge finial
    // nilavilakku (brass lamp) by the door at dusk
    R(x + 25, B - 7, 1, 3, lit(M.brass, .9)); R(x + 24, B - 8, 3, 1, lit(M.brass, 1));
    if (N > .2){ R(x + 25, B - 10, 1, 2, '#ffdf80'); addLight(x + 25, B - 9, 10, [255, 190, 90], .5 + N * .5); }
    // tulsi thara + AH mailbox
    R(x + 74, B - 9, 9, 9, lit(M.wall, .85)); R(x + 74, B - 10, 9, 1, lit(M.laterite, .8));
    for (const [dx, dy] of [[2, -13], [4, -15], [6, -13], [3, -12], [5, -12], [4, -11]]) R(x + 74 + dx, B + dy, 1, 1, lit(M.frond, .9));
    R(x + 90, B - 10, 1, 10, lit(M.wood, .5)); R(x + 86, B - 17, 10, 7, lit(M.hoodie, .9)); R(x + 86, B - 11, 10, 1, lit(M.hoodie, .5));
    pixText(ctx, 'AH', x + 87, B - 16, '#1a0d08');
  },
  shed(x, time){                          // the maker shed: corrugated roof, code on screen, an Arduino blinking
    const B = PATH, N = P.night;
    R(x - 8, B - 34, 64, 34, lit([60, 50, 46], .4));
    for (let i = 0; i < 64; i += 6) R(x - 8 + i, B - 34, 1, 34, lit([60, 50, 46], .3));
    for (let i = 0; i < 5; i++) for (let xx = x - 14 + i; xx < x + 62; xx++) R(xx, B - 38 - i + Math.round((xx - x) * .04), 1, 1, lit(M.metal, (xx % 3 ? .9 : .6) - i * .04));
    R(x - 10, B - 34, 2, 34, lit(M.wood, .6)); R(x + 56, B - 34, 2, 34, lit(M.wood, .6));
    // bench
    R(x, B - 14, 44, 2, lit(M.woodLt, .9)); R(x, B - 12, 44, 1, lit(M.wood, .5));
    R(x + 2, B - 12, 2, 12, lit(M.wood, .55)); R(x + 40, B - 12, 2, 12, lit(M.wood, .55));
    // monitor with live code
    R(x + 16, B - 32, 22, 15, '#15161c'); R(x + 17, B - 31, 20, 12, '#071a22');
    const lc = ['#5ee0ff', '#7ddc6f', '#ffd166', '#ff6a3d', '#a98bff'];
    for (let i = 0; i < 5; i++){ const len = 4 + (hash('c' + i + Math.floor(time * 1.5)) % 12); R(x + 18 + (i % 3) * 2, B - 30 + i * 2, len, 1, lc[i]); }
    if (Math.floor(time * 2) % 2) R(x + 18, B - 20, 2, 1, '#fff');
    R(x + 26, B - 17, 2, 3, '#15161c'); R(x + 23, B - 15, 8, 1, '#15161c');
    addLight(x + 27, B - 25, 16, [94, 224, 255], .35 + N * .5);
    // Arduino + breadboard + LEDs
    R(x + 3, B - 17, 9, 3, '#1c7a86'); R(x + 4, B - 17, 2, 1, '#d0d0d0');
    R(x + 39, B - 16, 4, 2, '#e8e4dc');
    const blink = Math.floor(time * 3) % 3;
    R(x + 40, B - 17, 1, 1, blink === 0 ? '#ff4040' : '#5a1a1a'); R(x + 42, B - 17, 1, 1, blink === 1 ? '#40ff60' : '#1a4a1a');
    if (blink === 0) addLight(x + 40, B - 17, 4, [255, 60, 60], .6);
    ctx.fillStyle = '#ff5c8a'; for (let i = 0; i < 26; i++) ctx.fillRect(x + 12 + i, B - 16 + Math.round(Math.sin(i / 26 * Math.PI) * -2), 1, 1);
    // desk lamp
    R(x + 8, B - 26, 1, 10, lit(M.metal, .7)); R(x + 8, B - 26, 6, 1, lit(M.metal, .7)); R(x + 12, B - 25, 4, 2, lit(M.hoodie, .9));
    addLight(x + 14, B - 22, 10, [255, 210, 140], .25 + N * .5);
    // stool
    R(x - 6, B - 9, 7, 2, lit(M.woodLt, .8)); R(x - 5, B - 7, 1, 7, lit(M.wood, .5)); R(x - 1, B - 7, 1, 7, lit(M.wood, .5));
  },
  arcade(x, time){
    [[255, 92, 138], [94, 224, 255]].forEach((c, i) => {
      const bx = x + i * 22, B = PATH, [kl, kr] = sideK(bx + 8, .95, .5);
      R(bx, B - 38, 16, 38, lit(c, kr * .8)); R(bx, B - 38, 3, 38, lit(c, kl * .55));
      R(bx + 3, B - 38, 13, 6, '#fff0c0'); pixText(ctx, i ? 'AI' : 'IOT', bx + 4, B - 37, '#c0303a');
      addLight(bx + 9, B - 35, 10, c, .3 + P.night * .4);
      R(bx + 3, B - 31, 13, 2, lit([20, 20, 30], .6));
      R(bx + 4, B - 29, 11, 10, '#05060c');
      const f = Math.floor(time * 4 + i * 2);
      for (let k = 0; k < 4; k++) R(bx + 5 + ((k * 3 + f) % 9), B - 28 + (k % 2) * 2, 1, 1, ['#7ddc6f', '#ffd166', '#5ee0ff', '#ff6a3d'][k]);
      R(bx + 5 + (f % 8), B - 21, 2, 1, '#fff');
      addLight(bx + 9, B - 24, 9, [140, 200, 255], .3 + P.night * .4);
      R(bx + 2, B - 19, 14, 4, lit([30, 30, 40], .7)); R(bx + 5, B - 20, 1, 2, '#222'); R(bx + 4, B - 21, 3, 1, '#ff4040');
      R(bx + 10, B - 18, 2, 1, '#ffd166'); R(bx + 13, B - 18, 2, 1, '#ff6a3d');
      R(bx + 7, B - 10, 3, 4, lit([20, 20, 30], .6)); R(bx + 8, B - 9, 1, 2, '#ff8a3d');
    });
  },
  tower(x, time){
    const B = PATH, [kl, kr] = sideK(x + 9, 1, .5), Hh = 86;
    for (let i = 0; i < Hh; i++){
      const w = Math.round(lerp(18, 3, i / Hh)), l = x + 9 - (w >> 1), r = x + 9 + (w >> 1);
      R(l, B - i, 1, 1, lit(M.steel, kl)); R(r, B - i, 1, 1, lit(M.steel, kr));
      const seg = i % 10;
      if (seg === 0) R(l, B - i, w + 1, 1, lit(M.steel, .7));
      else { const t = seg / 10; R(Math.round(lerp(l, r, t)), B - i, 1, 1, lit(M.steel, .55)); R(Math.round(lerp(r, l, t)), B - i, 1, 1, lit(M.steel, .55)); }
    }
    R(x + 3, B - 60, 3, 6, lit(M.white, .85)); R(x + 13, B - 70, 3, 6, lit(M.white, .8));
    R(x + 9, B - Hh - 6, 1, 6, lit(M.steel, .8));
    const on = Math.floor(time * 1.4) % 2 === 0;
    R(x + 8, B - Hh - 8, 3, 2, on ? '#ff3030' : '#5a1818');
    if (on) addLight(x + 9, B - Hh - 7, 10, [255, 50, 50], .7);
    const r = (time * 16) % 26;
    ctx.fillStyle = css([94, 224, 255], .7 * (1 - r / 26));
    for (let a = -.9; a <= .9; a += .1){
      ctx.fillRect(Math.round(x + 9 + Math.cos(a) * (6 + r)), Math.round(B - Hh - 7 - Math.sin(a) * (3 + r * .5)), 1, 1);
      ctx.fillRect(Math.round(x + 9 - Math.cos(a) * (6 + r)), Math.round(B - Hh - 7 - Math.sin(a) * (3 + r * .5)), 1, 1);
    }
    // solar panel + sensor node
    for (let i = 0; i < 6; i++) R(x + 24 + i, B - 12 - i, 14, 1, i % 2 ? '#1d3a7a' : '#2a54a8');
    R(x + 30, B - 7, 2, 7, lit(M.metal, .6));
    R(x - 14, B - 10, 9, 10, lit([44, 46, 72], .8)); R(x - 12, B - 8, 2, 2, Math.floor(time * 3) % 2 ? '#40ff60' : '#1a4a1a');
  },
  board(x, time){                         // the quest board, lantern and flags
    const B = PATH, N = P.night;
    R(x, B - 30, 2, 30, lit(M.wood, .55)); R(x + 40, B - 30, 2, 30, lit(M.wood, .55));
    R(x - 3, B - 33, 48, 3, lit(M.tile, .8)); R(x - 3, B - 30, 48, 1, lit(M.tile, .45));
    R(x + 2, B - 29, 38, 20, lit(M.woodLt, .75)); for (let i = 0; i < 20; i += 4) R(x + 2, B - 29 + i, 38, 1, lit(M.wood, .5));
    [[5, -27, 9, 8, '#f4ecd8'], [16, -26, 8, 10, '#ffe08a'], [27, -27, 10, 7, '#f4ecd8'], [8, -18, 8, 7, '#bde8ff'], [28, -19, 9, 8, '#ffd0d8']].forEach(([dx, dy, w, h, c]) => {
      R(x + dx, B + dy, w, h, lit(hex(c), .95)); R(x + dx + w / 2 | 0, B + dy, 1, 1, '#d03030');
      for (let l = 2; l < h - 1; l += 2) R(x + dx + 1, B + dy + l, w - 2 - (l % 3), 1, lit([90, 80, 70], .7));
    });
    R(x + 41, B - 27, 5, 1, lit(M.metal, .6)); R(x + 44, B - 26, 3, 4, lit(M.brass, .9));
    R(x + 45, B - 25, 1, 2, N > .2 ? '#fff0a0' : '#c08a30'); addLight(x + 45, B - 24, 14, [255, 200, 110], .3 + N * .7);
    ['#7ddc6f', '#5ee0ff', '#ffd166'].forEach((c, i) => {
      const fx = x + 52 + i * 11, h = 30 + i * 7;
      R(fx, B - h, 1, h, lit(M.steel, .7));
      for (let k = 0; k < 9; k++) R(fx + 1 + k, B - h + 1 + Math.round(Math.sin(time * 5 + k * .7 + i)), 1, 5, lit(hex(c), .9 - k * .02));
    });
  },
  camp(x, time){
    const B = PATH, [kl, kr] = sideK(x + 18, 1, .45), N = P.night;
    for (let i = 0; i < 22; i++){
      const w = i;
      R(x + 22 - w, B - 22 + i, w, 1, lit(M.tent, kl * .85)); R(x + 22, B - 22 + i, w, 1, lit(M.tent, kr * .85));
    }
    for (let i = 8; i < 22; i++){ const w = (i - 8) >> 1; R(x + 22 - w, B - 22 + i, w * 2 + 1, 1, N > .3 ? '#7a3a1a' : '#1a0d08'); }
    if (N > .3) addLight(x + 22, B - 5, 10, [255, 160, 70], N * .6);
    R(x + 21, B - 24, 2, 3, lit(M.wood, .6));
    // fire with a ring of stones
    const fx = x + 52;
    addLight(fx, B - 6, 36, [255, 150, 60], .25 + N * .45);
    for (let i = -7; i <= 7; i += 3) R(fx + i, B - 2, 2, 2, lit(M.stone, .7));
    R(fx - 6, B - 4, 12, 2, lit(M.wood, .6)); R(fx - 4, B - 5, 8, 1, lit(M.wood, .4));
    const f = Math.floor(time * 9);
    [[0, -4, 4, '#ff5a2a'], [-2, -7, 3, '#ff6a3d'], [1, -10, 3, '#ffa03a'], [-1, -13, 2, '#ffd166'], [0, -16, 1, '#fff2b0']].forEach(([dx, dy, w, c], i) => R(fx + dx + ((f + i) % 3 === 0 ? 1 : 0) - (w >> 1), B + dy, w + 1, 3, c));
    for (const e of EMBERS){
      const k = (time * .35 * e.s + e.p) % 1;
      ctx.fillStyle = css([255, 200, 90], 1 - k); ctx.fillRect(Math.round(fx + e.x + Math.sin(k * 8 + e.p * 6) * 4), Math.round(B - 10 - k * 56), 1, 1);
    }
    R(fx + 14, B - 4, 16, 4, lit(M.wood, .8)); R(fx + 14, B - 4, 16, 1, lit(M.woodLt, 1)); R(fx + 29, B - 4, 1, 4, lit(M.woodLt, .7));
    // guitar leaning on the log
    R(fx + 32, B - 6, 5, 6, lit(M.woodLt, 1)); R(fx + 33, B - 5, 2, 2, '#2a1a10'); R(fx + 34, B - 16, 1, 10, lit(M.wood, .5));
  }
};

/* ---------- the hero: drawn procedurally, lit like everything else ---------- */
const heroCv = document.createElement('canvas'); heroCv.width = 36; heroCv.height = 40;
const hc = heroCv.getContext('2d');
function drawHero(phase, walking, time, kLit, kSh){
  hc.clearRect(0, 0, 36, 40);
  const ox = 18, oy = 38;
  const D = (x, y, w, h, c) => { hc.fillStyle = c; hc.fillRect(ox + x, oy + y, w, h); };
  const s = walking ? Math.sin(phase) : 0, cph = walking ? Math.cos(phase) : 0;
  const bob = walking ? -Math.round(Math.abs(cph)) : (Math.floor(time * 1.3) % 2 ? 0 : -1) * 0;
  const breathe = !walking && Math.floor(time * 1.2) % 2 ? -1 : 0;
  const up = bob + breathe;
  const leg = (sw, front) => {
    const foot = Math.round(sw * 4), lift = walking ? Math.max(0, (front ? -cph : cph)) * 2 | 0 : 0;
    const col = lit(M.jeans, front ? kLit * .9 : kSh), colD = lit(M.jeans, front ? kSh : kSh * .8);
    for (let y = -13; y < -2; y++){
      const t = (y + 13) / 11, x = Math.round(lerp(front ? 0 : -1, foot, t) + Math.sin(t * Math.PI) * Math.abs(sw) * .8);
      D(x - 1, y - (t > .5 ? lift : 0) + up * (1 - t), 1, 1, colD); D(x, y - (t > .5 ? lift : 0) + up * (1 - t), 2, 1, col);
    }
    D(foot - 1, -3 - lift, 5, 2, lit(M.shoe, front ? .9 : .6)); D(foot - 1, -1 - lift, 5, 1, lit(M.sole, front ? .95 : .7));
  };
  leg(-s, false);
  // back arm
  const arm = (sw, front) => {
    const hx = Math.round(sw * 3.2), c = lit(M.hoodie, front ? kLit * .95 : kSh * .9), e = lit(M.hoodie, front ? kSh * .7 : kSh * .6);
    for (let y = 0; y < 8; y++){ const t = y / 7, ax = Math.round(lerp(0, hx, t)) - (front ? 0 : 1); D(ax, -22 + up + y, 2, 1, c); D(ax - 1, -22 + up + y, 1, 1, e); }
    D(hx - (front ? 0 : 1), -14 + up, 2, 2, lit(M.skin, front ? kLit : kSh));
  };
  arm(s, false);
  leg(s, true);
  const frontArm = () => arm(-s, true);
  // backpack with an antenna (an IoT kid, of course)
  D(-7, -22 + up, 4, 9, lit(M.pack, kSh)); D(-6, -22 + up, 3, 1, lit(M.pack, kLit * .9));
  D(-6, -28 + up, 1, 6, lit(M.steel, .8));
  const led = Math.floor(time * 2) % 2;
  D(-6, -29 + up, 1, 1, led ? '#7dff6a' : '#2a6a2a');
  // torso
  for (let x = -4; x <= 3; x++){
    const k = x <= -3 ? kSh : x >= 2 ? kLit : (kLit + kSh) / 2 + .1;
    D(x, -23 + up, 1, 10, lit(M.hoodie, k));
  }
  D(-4, -14 + up, 8, 1, lit(M.hoodie, kSh * .8));                  // hem
  D(1, -21 + up, 1, 3, lit(M.white, .9)); D(-1, -21 + up, 1, 2, lit(M.white, .8)); // drawstrings
  D(-1, -17 + up, 5, 1, lit(M.hoodie, kSh));                        // pocket
  D(-5, -23 + up, 2, 1, lit(M.pack, kSh * .8));                    // strap
  frontArm();
  // head
  D(-1, -24 + up, 3, 1, lit(M.skin, kSh));                          // neck
  for (let y = -31; y < -24; y++) for (let x = -3; x <= 3; x++){
    const k = x >= 2 ? kLit * 1.02 : x <= -2 ? kSh : (kLit + kSh) / 2 + .08;
    D(x, y + up, 1, 1, lit(M.skin, k));
  }
  D(4, -27 + up, 1, 1, lit(M.skin, kLit * .95));                    // nose
  D(-1, -28 + up, 1, 2, lit(M.skin, kSh * .85));                    // ear
  const blink = time % 3.6 < .12;
  D(2, -28 + up, 1, 1, blink ? lit(M.skin, kSh) : '#1a1210');       // eye
  D(2, -29 + up, 2, 1, lit(M.skin, kSh * .8));                     // brow shadow
  D(2, -25 + up, 2, 1, lit([150, 80, 64], kSh * 1.1));              // mouth
  D(-1, -25 + up, 2, 1, lit(M.skin, kSh * .85));                    // jaw shadow
  // hair: volume on top, swept fringe
  D(-4, -33 + up, 8, 2, lit(M.hair, .7)); D(-3, -34 + up, 6, 1, lit(M.hair, .8));
  D(-4, -31 + up, 3, 4, lit(M.hair, .55)); D(-4, -27 + up, 2, 2, lit(M.hair, .45));
  D(0, -31 + up, 4, 1, lit(M.hair, .7));
  D(-1, -34 + up, 2, 1, lit(M.hair, 1.4));                          // shine
  const id = hc.getImageData(0, 0, 36, 40), a = id.data, o = new Uint8ClampedArray(a);
  for (let y = 0; y < 40; y++) for (let x = 0; x < 36; x++){
    const i = (y * 36 + x) * 4; if (a[i + 3]) continue;
    const n = (dx, dy) => { const X = x + dx, Y = y + dy; return X >= 0 && Y >= 0 && X < 36 && Y < 40 && a[((Y * 36 + X) * 4) + 3]; };
    if (n(1, 0) || n(-1, 0) || n(0, 1) || n(0, -1)){ o[i] = 22; o[i + 1] = 16; o[i + 2] = 26; o[i + 3] = 210; }
  }
  hc.putImageData(new ImageData(o, 36, 40), 0, 0);
  return heroCv;
}

/* ---------- critters ---------- */
function drawBirds(time){
  if (P.night > .4) return;
  ctx.fillStyle = lit([40, 40, 52], .5);
  for (let i = 0; i < 5; i++){
    const x = Math.round(((time * 8 + i * 41) % (W + 60)) - 30), y = Math.round(40 + i * 6 + Math.sin(time * 1.2 + i) * 4);
    const up = Math.floor(time * 5 + i) % 2;
    ctx.fillRect(x, y, 1, 1); ctx.fillRect(x - 1, y - up, 1, 1); ctx.fillRect(x + 1, y - up, 1, 1); ctx.fillRect(x - 2, y - 1 + up, 1, 1); ctx.fillRect(x + 2, y - 1 + up, 1, 1);
  }
}
function drawFireflies(time){
  if (P.night < .4) return;
  for (const f of FLIES){
    const x = Math.round(((f.x * W + Math.sin(time * .5 * f.s + f.p) * 22) % W + W) % W);
    const y = Math.round(WB + 4 - f.y * 60 + Math.cos(time * .8 * f.s + f.p) * 6);
    const a = (P.night - .4) * 1.6 * Math.max(0, Math.sin(time * 1.8 * f.s + f.p));
    if (a > .05){ ctx.fillStyle = css([230, 255, 150], a); ctx.fillRect(x, y, 1, 1); addLight(x, y, 3, [200, 255, 120], a * .8); }
  }
}
function drawMist(time){
  const amt = P.mist; if (amt < .03) return;
  const col = mix(P.hor, [255, 255, 255], .35);
  for (let i = 0; i < 7; i++){
    const y = WT - 14 + i * 4, dir = i % 2 ? 1 : -1;
    for (let x = 0; x < W; x += 2){
      const n = nMist((x + time * 4 * dir) * .03 + i * 13);
      if (n > .45){ ctx.fillStyle = css(col, (n - .45) * amt * .5); ctx.fillRect(x, y, 2, 3); }
    }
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
  if (Math.abs(v) > .02){ face = v < 0 ? 1 : 0; stride += Math.abs(v) * .16; lastMove = now; }
  const walking = now - lastMove < 120;

  P = palette(t);
  const pkey = (t * 400 | 0) + ':' + W;
  lights = [];

  renderSky(pkey);
  const bodies = renderBodies(t, time);
  renderClouds(cam, time);
  renderTerrain(cam, pkey + ':' + Math.round(cam) + ':' + Math.round(lightX / 8));
  ctx.putImageData(img, 0, 0);
  drawBirds(time);
  drawFarBank(cam, time);
  drawWater(time, bodies);
  drawBoat(cam, time);
  drawMist(time);
  renderGround(cam, pkey + ':' + Math.round(cam));
  drawNear(cam, time);
  for (const l of landmarks){
    const sx = Math.round(l.x - cam);
    if (sx < -140 || sx > W + 40) continue;
    signpost(sx - 26, l.n);
    LM[l.kind](sx, time);
  }

  // hero + soft contact shadow cast away from the light
  const sdx = lightX > charX ? -2 : 2;
  ctx.fillStyle = css([0, 0, 0], .28); ctx.fillRect(charX - 6 + sdx, FEET, 13, 2); ctx.fillRect(charX - 4 + sdx, FEET + 2, 9, 1);
  const hero = drawHero(stride, walking, time, .98, .5);
  if (face){ ctx.save(); ctx.translate(charX + 18, 0); ctx.scale(-1, 1); ctx.drawImage(hero, 0, FEET - 38); ctx.restore(); }
  else ctx.drawImage(hero, charX - 18, FEET - 38);
  if (P.night > .5) addLight(charX - (face ? -6 : 6), FEET - 29, 5, [125, 255, 106], .5);

  drawForeground(cam, time);
  drawFireflies(time);
  drawLights();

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
    if (!P) P = palette(.62);
    const hero = drawHero(0, false, 1, 1, .55);
    x.drawImage(hero, 8, 3, 22, 25, -2, 2, 44, 50);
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
