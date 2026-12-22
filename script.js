(() => {
'use strict';
const BG = [7, 5, 10], DUR = 5.6, FADE = 1.1, LV = 14, TAU = Math.PI * 2;
// 0 caramel/gold dough, 1 strawberry glaze, 2 cream sparkle
const TINT = [[244, 184, 92], [255, 118, 166], [255, 240, 208]];
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'DejaVu Sans Mono','Liberation Mono',monospace";
const THAI = "'Sarabun','Noto Sans Thai','Leelawadee UI','Thonburi','Sukhumvit Set','Tahoma',sans-serif";
const STY = [];
TINT.forEach(c => { for (let k = 0; k < LV; k++) { const f = Math.pow((k + 1) / LV, 1.1); STY.push('rgb(' + BG.map((b, j) => Math.round(b + (c[j] - b) * f)).join(',') + ')'); } });

const cv = document.getElementById('c'), cx = cv.getContext('2d', { alpha: false });
const gl = document.getElementById('glow'), gx = gl.getContext('2d');
let W, H, fs, cw, chh, cols, rows, N, A, B, fc, fb, ft, sty, cnt, ord, dustC, dustB, dustP, dustT, masks;

const hs = i => ((i * 2654435761) >>> 0) / 4294967296;
const mkBuf = () => ({ c: new Array(N).fill(''), b: new Float32Array(N), t: new Uint8Array(N), z: new Float32Array(N) });
const clr = o => { o.c.fill(''); o.b.fill(0); o.z.fill(0); };
function put(o, col, row, ch, b, t, z) {
  if (col < 0 || row < 0 || col >= cols || row >= rows) return;
  const i = row * cols + col;
  if (z >= o.z[i]) { o.c[i] = ch; o.b[i] = b; o.t[i] = t; o.z[i] = z; }
}

/* ---------- text -> glyph-grid mask (supersampled so Thai diacritics survive) ---------- */
function makeMask(lines, maxWf, maxHf, lh, yc = 0.5) {
  const S = 5, mw = cols * S, mh = rows * S;
  const m = document.createElement('canvas'); m.width = mw; m.height = mh;
  const g = m.getContext('2d', { willReadFrequently: true });
  g.setTransform(S / cw, 0, 0, S / chh, 0, 0); // physical px -> mask px (undistorted text)
  g.font = '700 100px ' + THAI;
  let wmax = 1; lines.forEach(l => { wmax = Math.max(wmax, g.measureText(l).width); });
  const F = Math.min(100 * W * maxWf / wmax, H * maxHf / (lines.length * lh));
  g.font = '700 ' + F + 'px ' + THAI; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff';
  const th = lines.length * lh * F, y0 = H * yc - th / 2;
  lines.forEach((l, k) => g.fillText(l, W / 2, y0 + (k + 0.5) * lh * F));
  const d = g.getImageData(0, 0, mw, mh).data, M = new Float32Array(N), L = new Uint8Array(N);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let s = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) s += d[(((r * S + y) * mw) + c * S + x) * 4 + 3];
    const i = r * cols + c;
    M[i] = Math.min(1, Math.max(0, (s / (255 * S * S) - 0.2) / 0.6));
    L[i] = Math.max(0, Math.min(lines.length - 1, Math.floor(((r + 0.5) * chh - y0) / (lh * F))));
  }
  const P = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (M[i] >= 0.1) { const c = i % cols, r = (i / cols) | 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -2; dc <= 2; dc++) { const cc = c + dc, rr_ = r + dr; if (cc >= 0 && cc < cols && rr_ >= 0 && rr_ < rows) P[rr_ * cols + cc] = 1; } }
  return { m: M, l: L, p: P };
}

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  fs = Math.max(10, Math.round(Math.min(W / 160, H / 50)));
  cols = Math.max(40, Math.floor(W / (fs * 0.62))); rows = Math.max(24, Math.floor(H / (fs * 1.12)));
  cw = W / cols; chh = H / rows; N = cols * rows;
  cx.font = fs + 'px ' + MONO; cx.textAlign = 'center'; cx.textBaseline = 'middle';
  gl.width = Math.max(96, Math.round(W / 6)); gl.height = Math.max(54, Math.round(gl.width * H / W));
  A = mkBuf(); B = mkBuf();
  fc = new Array(N).fill(''); fb = new Float32Array(N); ft = new Uint8Array(N);
  sty = new Int16Array(N); ord = new Int32Array(N); cnt = new Int32Array(STY.length + 1);
  dustC = new Array(N).fill(''); dustB = new Float32Array(N); dustP = new Float32Array(N); dustT = new Uint8Array(N);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const g = ['.', '+', '*', ':', "'", '`', '·'];
  for (let i = 0; i < N; i++) if (rnd() < 0.022) { dustC[i] = g[(rnd() * g.length) | 0]; dustB[i] = 0.14 + rnd() * 0.2; dustP[i] = rnd() * TAU; dustT[i] = rnd() < 0.35 ? 2 : 0; }
  masks = {
    title: makeMask(['6 หน่อ', 'ห่อโดนัท'], 0.84, 0.74, 1.5),
    cta: makeMask(['แวะชิมก่อนหมด', '• SC1 •'], 0.84, 0.62, 1.4)
  };
  layoutQR();
}

/* ---------- scene 1: z-buffered donut + sprinkles ---------- */
const PHN = 225, PC = new Float32Array(PHN), PS = new Float32Array(PHN), THR = new Float32Array(PHN);
for (let j = 0; j < PHN; j++) {
  const p = j * TAU / PHN; PC[j] = Math.cos(p); PS[j] = Math.sin(p);
  THR[j] = -0.1 + 0.3 * Math.sin(5 * p) + 0.15 * Math.sin(9 * p + 2); // wavy glaze drip edge
}
const SPR = []; { let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  while (SPR.length < 80) { const j = (r() * PHN) | 0, th = r() * TAU;
    if (Math.sin(th) > THR[j] + 0.12) SPR.push({ j, th, ch: '/\\-|'[(r() * 4) | 0], t: r() < 0.7 ? 2 : 0 }); } }
const RAMP = '.,-~:;=!*#$@';
function donut(o, t) {
  donutFX(o, t);
  const K2 = 6, R1 = 1, R2 = 2, base = Math.min(H * 0.84, W * 0.86) / 2, K1 = base * K2 / 3.1 * 0.92;
  const a = t * 0.8 + 0.6, bb = t * 0.5, sA = Math.sin(a), cA = Math.cos(a), sB = Math.sin(bb), cB = Math.cos(bb);
  const cxp = W / 2, cyp = H / 2 + Math.sin(t * 1.3) * H * 0.015;
  for (let th = 0; th < TAU; th += 0.06) {
    const ct = Math.cos(th), st = Math.sin(th), cr = R2 + R1 * ct, cy = R1 * st;
    for (let j = 0; j < PHN; j++) {
      const cp = PC[j], sp = PS[j];
      const x = cr * (cB * cp + sA * sB * sp) - cy * cA * sB;
      const y = cr * (sB * cp - sA * cB * sp) + cy * cA * cB;
      const z = K2 + cA * cr * sp + cy * sA, oz = 1 / z;
      const L = cp * ct * sB - cA * ct * sp - sA * st + cB * (cA * st - ct * sA * sp);
      const idx = Math.max(0, Math.min(11, Math.floor((L + 0.35) * 7.2)));
      const glaze = st > THR[j];
      let tn = glaze ? 1 : 0, b = (glaze ? 0.35 : 0.25) + (glaze ? 0.65 : 0.7) * idx / 11;
      if (glaze && L > 1.0) tn = 2;
      put(o, Math.floor((cxp + x * K1 * oz) / cw), Math.floor((cyp - y * K1 * oz) / chh), RAMP[idx], b, tn, oz);
    }
  }
  for (const s of SPR) {
    const ct = Math.cos(s.th), st = Math.sin(s.th), cr = R2 + 1.04 * ct, cy = 1.04 * st, cp = PC[s.j], sp = PS[s.j];
    const x = cr * (cB * cp + sA * sB * sp) - cy * cA * sB;
    const y = cr * (sB * cp - sA * cB * sp) + cy * cA * cB;
    const z = K2 + cA * cr * sp + cy * sA, oz = 1 / z;
    put(o, Math.floor((cxp + x * K1 * oz) / cw), Math.floor((cyp - y * K1 * oz) / chh), s.ch, 0.95, s.t, oz * 1.004);
  }
}

/* ---------- scenes 2 & 4: OVER-THE-TOP glyph-grid text ---------- */
const RAMP2 = ' .:-=+*#%@';
function frame(o, t, rev) {
  const mc = Math.max(2, Math.round(cols * 0.03)), mr = Math.max(2, Math.round(rows * 0.07)), ph = Math.floor(t * 18);
  const pts = [];
  for (let c = mc; c < cols - mc; c++) pts.push([c, mr, '=']);
  for (let r = mr; r < rows - mr; r++) pts.push([cols - mc - 1, r, '|']);
  for (let c = cols - mc - 1; c >= mc; c--) pts.push([c, rows - mr - 1, '=']);
  for (let r = rows - mr - 1; r >= mr; r--) pts.push([mc, r, '|']);
  const lim = pts.length * Math.min(1, rev * 1.3);
  pts.forEach((p, k) => {
    if (k > lim) return;
    const on = (((k - ph) % 8) + 8) % 8 < 4;
    put(o, p[0], p[1], on ? p[2] : '.', on ? 0.9 : 0.3, on ? 1 : 0, 0.9);
  });
  [[mc, mr], [cols - mc - 1, mr], [mc, rows - mr - 1], [cols - mc - 1, rows - mr - 1]].forEach(p => put(o, p[0], p[1], '@', 1, 2, 2));
}
// big tilted orbit of glyphs (3D halo) – front half big/bright, back half dim; always behind the text
function halo(o, t, rx, ry, rot, spin, n, tn, zf = 0.6, zb = 0.6) {
  const cr = Math.cos(rot), sr = Math.sin(rot);
  for (let k = 0; k < n; k++) {
    const a = k / n * TAU + spin, x = Math.cos(a) * rx, s = Math.sin(a), y = s * ry;
    const px = W / 2 + x * cr - y * sr, py = H / 2 + x * sr + y * cr;
    const front = s > 0;
    put(o, Math.floor(px / cw), Math.floor(py / chh), front ? (s > 0.7 ? '@' : 'O') : (s < -0.7 ? '.' : 'o'),
      front ? 0.6 + 0.4 * s : 0.25, (k % 23 === 0) ? 2 : tn, front ? zf : zb);
  }
}
function textScene(o, t, M, cta) {
  const maxR = Math.hypot(W, H) / 2, rev = Math.min(1, t / 0.9);
  // 1) sprinkle storm raining behind the text
  const SC_ = cta ? 200 : 170;
  for (let k = 0; k < SC_; k++) {
    const x = hs(k * 3 + 1) * cols, spd = 7 + hs(k * 3 + 2) * 16, y = (hs(k * 3 + 3) * rows + t * spd) % rows;
    const c = Math.floor(x + Math.sin(t * 1.5 + k) * 1.2), r = Math.floor(y), tn = k % 3 === 0 ? 2 : (k % 3 === 1 ? 1 : 0);
    put(o, c, r, '/\\|-'[k & 3], 0.55, tn, 0.5);
    put(o, c, r - 1, '.', 0.25, tn, 0.45);
  }
  // 2) two counter-rotating 3D orbit rings
  const fadeIn = Math.min(1, Math.max(0, (t - 0.5) / 0.8));
  if (fadeIn > 0) {
    const n = Math.floor(260 * fadeIn);
    halo(o, t, W * 0.47, H * 0.30, t * 0.35, t * 1.1, n, 0);
    halo(o, t, W * 0.44, H * 0.40, -t * 0.28 + 1.1, -t * 0.9, n, 1);
    if (cta) halo(o, t, W * 0.49, H * 0.22, t * 0.5 + 2, t * 1.5, n, 0);
  }
  // 3) text: vortex assembly -> shockwave pulses -> sweep shimmer
  const sw = ((t * 0.5) % 1.7) - 0.35, wr = t > 1.3 ? (((t - 1.3) * 0.5) % 1.35) * maxR * 1.5 : -9e9, bw = maxR * 0.06;
  for (let i = 0; i < N; i++) {
    const m = M.m[i]; if (m < 0.1) { if (M.p[i] && rev > 0.5) put(o, i % cols, (i / cols) | 0, ' ', 1, 0, 0.97); continue; }
    const c0 = i % cols, r0 = (i / cols) | 0, nx = c0 / cols, ny = r0 / rows, h = hs(i);
    let p = (t - (h * 0.45 + (cta ? Math.abs(nx - 0.5) * 0.4 : nx * 0.3))) / 0.95;
    if (p <= 0) continue; if (p > 1) p = 1;
    let col = c0, row = r0, k = Math.min(9, Math.floor(Math.pow(m, 0.7) * 10));
    let ch = RAMP2[k]; if (k >= 8) ch = h > 0.55 ? '@' : '#';
    let b = 0.5 + 0.5 * m, tn = M.l[i];
    if (p < 1) { // flying in on a spiral
      const e = 1 - Math.pow(1 - p, 3), ang = hs(i + 9) * TAU, R0 = Math.max(cols, rows * 1.8) * (0.5 + hs(i + 3) * 0.7), q = 1 - e;
      const ox = Math.cos(ang) * R0 * q, oy = Math.sin(ang) * R0 * 0.5 * q, s = q * 5, cs = Math.cos(s), sn = Math.sin(s);
      col = Math.round(c0 + ox * cs - oy * sn); row = Math.round(r0 + ox * sn + oy * cs);
      ch = p < 0.6 ? '*' : '+'; tn = 2; b = 0.4 + 0.6 * e;
    } else {
      const dx = (c0 - cols / 2) * cw, dy = (r0 - rows / 2) * chh, d = Math.hypot(dx, dy) || 1;
      const band = Math.exp(-Math.pow((d - wr) / bw, 2));
      if (band > 0.05) { if (!cta) { col += Math.round(band * dx / d * 1.6); row += Math.round(band * dy / d * 1.2); } b = Math.min(1, b + band * 0.5); if (band > 0.4) tn = 2; }
      const g = Math.max(0, 1 - Math.abs(nx * 0.8 + ny * 0.6 - sw) * 7);
      if (g > 0.3) { tn = 2; b = Math.min(1, b + g * 0.4); }
      if (m < 0.5 && ((((h * 997) | 0) + Math.floor(t * 6)) % 13) === 0) { tn = 2; b = 1; }
      b *= 0.92 + 0.08 * Math.sin(t * 2.6 + ny * 5);
    }
    put(o, col, row, ch, Math.min(1, b), tn, 1);
  }
  if (cta) frame(o, t, rev);
}

/* ---------- scene 3: HYPER warp tunnel (gear rings, roll, pulses, warp streaks) ---------- */
const STARS = []; { let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 260; k++) STARS.push({ a: r() * TAU, ph: r(), sp: 0.35 + r() * 0.55, tn: r() < 0.25 ? 2 : (r() < 0.5 ? 1 : 0) }); }
let PX = 0, PY = 0;
function tunnel(o, t) {
  const NR = 34, D = 30, near = 1.3, f = Math.min(W, H) * 0.3;
  const dist = t * 5.5 + 3 * Math.sin(t * 0.9), tw = 0.18 + 0.08 * Math.sin(t * 0.6);
  const ro = t * 0.3 + 0.5 * Math.sin(t * 0.5), cro = Math.cos(ro), sro = Math.sin(ro), Rb = 3 * (1 + 0.08 * Math.sin(t * 1.7));
  const bzf = z => Math.pow(1 - (z - near) / D, 1.7) * Math.min(1, (z - near) / 1.2);
  const pos = (a, z) => {
    const oz = 1 / z, rr = Rb * (1 + 0.16 * Math.cos(6 * a + z * 0.35 - t));
    const ax = 1.3 * Math.sin(z * 0.14 - t * 0.7), ay = 0.9 * Math.cos(z * 0.11 - t * 0.55);
    const x = ax * cro - ay * sro + rr * Math.cos(a + ro), y = ax * sro + ay * cro + rr * Math.sin(a + ro);
    PX = Math.floor((W / 2 + x * f * oz) / cw); PY = Math.floor((H / 2 + y * f * oz) / chh);
  };
  // warp-speed streaks flying out from the vanishing point (behind everything)
  const sc = Math.hypot(W, H) * 0.55;
  for (const s of STARS) {
    const u = (s.ph + t * s.sp) % 1, r = Math.pow(u, 2.3);
    for (let q = 0; q < 4; q++) {
      const rr = r * (1 - q * 0.05) * sc;
      put(o, Math.floor((W / 2 + Math.cos(s.a) * rr) / cw), Math.floor((H / 2 + Math.sin(s.a) * rr * 0.9) / chh),
        q === 0 ? '*' : (q < 3 ? '-' : '.'), (0.25 + 0.6 * u) * (1 - q * 0.22), s.tn, 0.001);
    }
  }
  // rails
  for (let r = 0; r < 16; r++) for (let z = near; z < near + D; z += 0.45) {
    pos(r / 16 * TAU + z * tw + t * 0.4, z);
    put(o, PX, PY, z < 8 ? ':' : '.', bzf(z) * 0.65, r % 4 === 0 ? 1 : 0, 1 / z * 0.98);
  }
  // gear-shaped rings with travelling energy pulses
  for (let i = 0; i < NR; i++) {
    const z = (((i * D / NR - dist) % D) + D) % D + near, oz = 1 / z, bz = bzf(z);
    const pu = 1 + 0.8 * Math.max(0, Math.sin(z * 0.8 - t * 5));
    const n = Math.min(480, Math.max(32, Math.floor(TAU * 3 * f * oz / cw * 0.9)));
    const ch = z < 3 ? '@' : z < 5 ? '#' : z < 8 ? 'O' : z < 12 ? 'o' : z < 18 ? '*' : '.';
    for (let k = 0; k < n; k++) {
      const a = k / n * TAU + z * tw + t * 0.4;
      pos(a, z);
      const spk = ((k * 7 + i * 13) % 29) === 0, b = Math.min(1, bz * pu * (spk ? 1.3 : 1) + 0.04);
      const tn = (spk || pu > 1.6) ? 2 : (i % 3 === 0 ? 1 : 0);
      put(o, PX, PY, ch, b, tn, oz);
      if (z < 6) put(o, PX + 1, PY, '#', b * 0.6, tn, oz * 0.99); // thick near rings
    }
  }
  // glowing core at the vanishing point
  const cr = Math.min(W, H) * 0.045, pls = 0.75 + 0.25 * Math.sin(t * 3);
  for (let dy = -6; dy <= 6; dy++) for (let dx = -12; dx <= 12; dx++) {
    const d = Math.hypot(dx * cw, dy * chh) / cr; if (d >= 1) continue;
    put(o, (cols >> 1) + dx, (rows >> 1) + dy, d < 0.3 ? '@' : d < 0.55 ? 'O' : d < 0.8 ? 'o' : '.', (1 - d) * pls, 2, 0.7);
  }
}

/* ---------- QR payment scene (Space) ---------- */
const QR_FILES = ['qr.png', 'qr.jpg', 'qr.jpeg', 'qr.webp'];
let qrReady = false, qrGeo = null, qrTry = 0, qrOn = false, qrE = 0, qT = 0;
const qrImg = new Image();
qrImg.onload = () => { qrReady = true; layoutQR(); };
qrImg.onerror = () => { if (++qrTry < QR_FILES.length) qrImg.src = QR_FILES[qrTry]; };
qrImg.src = QR_FILES[0];
const easeOutBack = x => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function layoutQR() {
  if (!W || !masks) return;
  const maxPH = H * 0.52, maxPW = W < H ? W * 0.8 : W * 0.62, pad = Math.min(maxPW, maxPH) * 0.055;
  const iw = qrReady ? qrImg.naturalWidth : 1, ih = qrReady ? qrImg.naturalHeight : 1;
  const sc = Math.min((maxPW - 2 * pad) / iw, (maxPH - 2 * pad) / ih), w = iw * sc, h = ih * sc, pw = w + 2 * pad, ph = h + 2 * pad;
  const x = (W - pw) / 2, y = (H - ph) / 2;
  qrGeo = { x, y, pw, ph, pad, iw: w, ih: h, up: qrReady && sc > 1,
    c0: Math.floor(x / cw) - 3, c1: Math.ceil((x + pw) / cw) + 2, r0: Math.floor(y / chh) - 2, r1: Math.ceil((y + ph) / chh) + 1 };
  const bt = y - 3 * chh, bb = H - (y + ph) - 3 * chh;
  masks.qrTop = bt > H * 0.07 ? makeMask(['สแกนจ่ายเลย!'], 0.9, Math.min(0.26, bt / H * 0.95), 1.35, bt / 2 / H) : null;
  masks.qrBot = bb > H * 0.07 ? makeMask(['ขอบคุณที่อุดหนุนนะ'], 0.9, Math.min(0.26, bb / H * 0.95), 1.35, (H - bb / 2) / H) : null;
}
function frameBox(o, t, rev, c0, r0, c1, r1) {
  const ph = Math.floor(t * 18), pts = [];
  for (let c = c0; c < c1; c++) pts.push([c, r0, '=']);
  for (let r = r0; r < r1; r++) pts.push([c1, r, '|']);
  for (let c = c1; c > c0; c--) pts.push([c, r1, '=']);
  for (let r = r1; r > r0; r--) pts.push([c0, r, '|']);
  const lim = pts.length * Math.min(1, rev * 1.3);
  pts.forEach((p, k) => { if (k > lim) return; const on = (((k - ph) % 8) + 8) % 8 < 4; put(o, p[0], p[1], on ? p[2] : '.', on ? 0.95 : 0.3, on ? 1 : 0, 0.9); });
  [[c0, r0], [c1, r0], [c0, r1], [c1, r1]].forEach(p => put(o, p[0], p[1], '@', 1, 2, 2));
}
function qText(o, t, M, tn0) {
  if (!M) return;
  const sw = ((t * 0.6) % 1.7) - 0.35, rev = Math.min(1, t / 0.7);
  for (let i = 0; i < N; i++) {
    const m = M.m[i], col = i % cols, row = (i / cols) | 0, nx = col / cols, h = hs(i);
    if (m < 0.1) { if (M.p[i] && rev > 0.4) put(o, col, row, ' ', 1, 0, 0.97); continue; } // dark backing plate = crisp text
    if (h * 0.6 + Math.abs(nx - 0.5) * 0.8 > rev * 1.3) continue;
    const g = Math.max(0, 1 - Math.abs(nx - sw) * 6);
    put(o, col, row, m > 0.75 ? '@' : m > 0.4 ? '#' : '+', 1, g > 0.3 ? 1 : tn0, 1);
  }
}
function qrScene(o, t) {
  const g = qrGeo, cxm = W / 2, cym = H / 2, maxR = Math.hypot(W, H) / 2, rin = Math.hypot(g.pw, g.ph) / 2;
  for (let r = 0; r < 18; r++) { // rotating sunburst rays
    const a = r / 18 * TAU + t * 0.3, ca = Math.cos(a), sa = Math.sin(a);
    for (let d = rin; d < maxR; d += cw * 1.1) {
      if (r % 3 === 0 && ((d / cw) | 0) % 3 === 0) continue;
      const u = (d - rin) / (maxR - rin);
      put(o, Math.floor((cxm + ca * d) / cw), Math.floor((cym + sa * d) / chh), u < 0.3 ? '*' : u < 0.6 ? '+' : '.', (1 - u) * 0.55, r % 2, 0.3);
    }
  }
  for (let k = 0; k < 3; k++) { // endless shockwave rings
    const u = (t * 0.4 + k / 3) % 1, R = u * maxR * 1.05, n = Math.min(1000, Math.floor(TAU * R / cw));
    for (let j = 0; j < n; j++) { const a = j / n * TAU; put(o, Math.floor((cxm + Math.cos(a) * R) / cw), Math.floor((cym + Math.sin(a) * R) / chh), 'O', (1 - u) * 0.9, k === 1 ? 1 : k === 2 ? 2 : 0, 0.55); }
  }
  const fi = Math.min(1, t / 0.6), n = Math.floor(260 * fi); // 3 orbit rings
  halo(o, t, W * 0.47, H * 0.30, t * 0.35, t * 1.1, n, 0);
  halo(o, t, W * 0.44, H * 0.40, -t * 0.28 + 1.1, -t * 0.9, n, 1);
  halo(o, t, W * 0.49, H * 0.22, t * 0.5 + 2, t * 1.5, n, 0);
  for (let k = 0; k < 220; k++) { // sprinkle storm
    const x = hs(k * 3 + 1) * cols, spd = 8 + hs(k * 3 + 2) * 18, y = (hs(k * 3 + 3) * rows + t * spd) % rows, c = Math.floor(x + Math.sin(t * 1.5 + k) * 1.2), r = Math.floor(y), tn = k % 3;
    put(o, c, r, '/\\|-'[k & 3], 0.6, tn === 0 ? 2 : tn === 1 ? 1 : 0, 0.5); put(o, c, r - 1, '.', 0.25, tn, 0.45);
  }
  for (let s = 0; s < 2; s++) for (let k = 0; k < 150; k++) { // confetti cannons from both bottom corners
    const q = k * 5 + s * 1000, u = (t * 0.55 + hs(q + 1)) % 1, vx = (0.25 + 0.55 * hs(q + 2)) * cols * (s ? -1 : 1), vy = rows * (1.8 + 1.4 * hs(q + 3));
    put(o, Math.floor((s ? cols * 0.99 : cols * 0.01) + vx * u), Math.floor(rows * 0.99 - vy * u * (1 - u)), '*+o@/\\'[k % 6], 0.95 - u * 0.35, k % 3 === 0 ? 2 : k % 3 === 1 ? 1 : 0, 0.9);
  }
  frameBox(o, t, Math.min(1, t / 0.8), g.c0, g.r0, g.c1, g.r1);
  qText(o, t, masks.qrTop, 2); qText(o, t, masks.qrBot, 0);
}
function drawQRPanel() { // real pixels (not glyphs) so phones can scan it
  if (qrE <= 0.001 || !qrGeo) return;
  const g = qrGeo, s = easeOutBack(Math.min(1, qrE)), a = Math.min(1, qrE * 2), w = g.pw * s, h = g.ph * s, x = W / 2 - w / 2, y = H / 2 - h / 2, k = gl.width / W;
  gx.clearRect((x - 8) * k, (y - 8) * k, (w + 16) * k, (h + 16) * k); // keep bloom off the QR so contrast stays scannable
  cx.save(); cx.globalAlpha = a;
  cx.shadowColor = 'rgba(255,130,175,0.85)'; cx.shadowBlur = 45 + 25 * Math.sin(qT * 3.5);
  cx.fillStyle = '#FFF9EC'; rr(cx, x, y, w, h, Math.min(w, h) * 0.05); cx.fill(); cx.shadowBlur = 0;
  if (qrReady) { cx.imageSmoothingEnabled = !g.up; cx.drawImage(qrImg, x + g.pad * s, y + g.pad * s, g.iw * s, g.ih * s); }
  else { cx.fillStyle = '#3a2418'; cx.font = '800 ' + Math.round(h * 0.06) + 'px ' + THAI; cx.fillText('วางไฟล์ qr.png', W / 2, H / 2); cx.font = fs + 'px ' + MONO; }
  cx.lineWidth = 5; cx.strokeStyle = '#F4B85C'; rr(cx, x + 2.5, y + 2.5, w - 5, h - 5, Math.min(w, h) * 0.05); cx.stroke();
  cx.setLineDash([14, 10]); cx.lineDashOffset = -qT * 70; cx.lineWidth = 3; cx.strokeStyle = '#FF76A6';
  const p = g.pad * 0.45 * s; rr(cx, x + p, y + p, w - 2 * p, h - 2 * p, Math.min(w, h) * 0.04); cx.stroke();
  cx.restore();
}

/* ---------- donut stage FX (fills the empty space around the donut) ---------- */
function donutFX(o, t) {
  const cxm = W / 2, cym = H / 2, maxR = Math.hypot(W, H) / 2, rin = Math.min(W, H) * 0.3;
  for (let r = 0; r < 20; r++) { // rotating sunburst behind the donut
    const a = r / 20 * TAU + t * 0.25, ca = Math.cos(a), sa = Math.sin(a);
    for (let d = rin; d < maxR; d += cw * 1.2) {
      if (r % 3 === 0 && ((d / cw) | 0) % 3 === 0) continue;
      const u = (d - rin) / (maxR - rin);
      put(o, Math.floor((cxm + ca * d) / cw), Math.floor((cym + sa * d) / chh), u < 0.3 ? '*' : u < 0.6 ? '+' : '.', (1 - u) * 0.42, r % 2, 0.03);
    }
  }
  for (let k = 0; k < 3; k++) { // endless shockwave rings
    const u = (t * 0.35 + k / 3) % 1, R = u * maxR * 1.05, n = Math.min(1000, Math.floor(TAU * R / cw));
    for (let j = 0; j < n; j++) { const a = j / n * TAU; put(o, Math.floor((cxm + Math.cos(a) * R) / cw), Math.floor((cym + Math.sin(a) * R) / chh), 'o', (1 - u) * 0.7, k === 1 ? 1 : k === 2 ? 2 : 0, 0.04); }
  }
  const fi = Math.min(1, t / 0.7), n = Math.floor(280 * fi); // Saturn-style rings: back half behind the donut, front half wraps over it
  halo(o, t, W * 0.46, H * 0.17, t * 0.3 + 0.3, t * 1.2, n, 0, 0.5, 0.05);
  halo(o, t, W * 0.42, H * 0.33, -t * 0.25 + 1.2, -t * 0.95, n, 1, 0.5, 0.05);
  halo(o, t, W * 0.30, H * 0.46, t * 0.4 + 2.2, t * 1.6, n, 0, 0.5, 0.05);
  for (let k = 0; k < 200; k++) { // sprinkle storm
    const x = hs(k * 3 + 1) * cols, spd = 8 + hs(k * 3 + 2) * 18, y = (hs(k * 3 + 3) * rows + t * spd) % rows, c = Math.floor(x + Math.sin(t * 1.5 + k) * 1.2), r = Math.floor(y), tn = k % 3;
    put(o, c, r, '/\\|-'[k & 3], 0.55, tn === 0 ? 2 : tn === 1 ? 1 : 0, 0.05); put(o, c, r - 1, '.', 0.22, tn, 0.04);
  }
  for (let k = 0; k < 70; k++) { // twinkling star bursts
    const pu = Math.sin(t * 2 + hs(k * 7 + 5) * TAU); if (pu < 0.2) continue;
    const c = Math.floor(hs(k * 7 + 1) * cols), r = Math.floor(hs(k * 7 + 2) * rows);
    put(o, c, r, '*', pu, 2, 0.06);
    if (pu > 0.6) for (let a = 1; a <= 3; a++) { put(o, c - a, r, '-', pu * 0.7, 2, 0.06); put(o, c + a, r, '-', pu * 0.7, 2, 0.06); if (a < 3) { put(o, c, r - a, '|', pu * 0.7, 2, 0.06); put(o, c, r + a, '|', pu * 0.7, 2, 0.06); } }
  }
}

const SC = [donut, (o, t) => textScene(o, t, masks.title, false), tunnel, (o, t) => textScene(o, t, masks.cta, true)];

/* ---------- compose / draw ---------- */
function compose(T, wa, hasB, wb) {
  for (let i = 0; i < N; i++) {
    let c = '', b = 0, t = 0;
    const va = A.c[i] ? A.b[i] * wa : 0, vb = hasB && B.c[i] ? B.b[i] * wb : 0;
    if (va >= vb && va > 0) { c = A.c[i]; b = va; t = A.t[i]; }
    else if (vb > 0) { c = B.c[i]; b = vb; t = B.t[i]; }
    else if (dustC[i]) { c = dustC[i]; b = dustB[i] * (0.6 + 0.4 * Math.sin(T * 0.9 + dustP[i])); t = dustT[i]; }
    fc[i] = c; fb[i] = b; ft[i] = t;
  }
}
function hudText(s, row, b, t) {
  const c0 = (cols - s.length) >> 1; if (c0 < 0) return;
  for (let k = 0; k < s.length; k++) if (s[k] !== ' ') { const i = row * cols + c0 + k; fc[i] = s[k]; fb[i] = b; ft[i] = t; }
}
function draw() {
  cx.fillStyle = '#07050A'; cx.fillRect(0, 0, W, H);
  cnt.fill(0);
  for (let i = 0; i < N; i++) {
    const b = fb[i];
    if (b < 0.04 || !fc[i] || fc[i] === ' ') { sty[i] = -1; continue; }
    const s = ft[i] * LV + Math.min(LV - 1, (b * LV) | 0);
    sty[i] = s; cnt[s + 1]++;
  }
  for (let s = 0; s < STY.length; s++) cnt[s + 1] += cnt[s];
  const st = cnt.slice();
  for (let i = 0; i < N; i++) if (sty[i] >= 0) ord[st[sty[i]]++] = i;
  const yo = fs * 0.04;
  for (let s = 0; s < STY.length; s++) {
    if (cnt[s] === cnt[s + 1]) continue;
    cx.fillStyle = STY[s];
    for (let k = cnt[s]; k < cnt[s + 1]; k++) {
      const i = ord[k];
      cx.fillText(fc[i], ((i % cols) + 0.5) * cw, (((i / cols) | 0) + 0.5) * chh + yo);
    }
  }
  gx.drawImage(cv, 0, 0, gl.width, gl.height); // downscaled copy -> CSS blur + screen blend = bloom
  drawQRPanel();
}

/* ---------- state / input ---------- */
let T = 0, cur = 0, nxt = -1, trS = 0, hold = 0, hudOn = true, lastAct = performance.now(), last = performance.now();
const tS = [0, 0, 0, 0], DURS = [8.2, 5.6, 5.6, 5.6]; // donut stays longer
function go(d) {
  if (qrOn) return;
  const n = (((nxt >= 0 ? nxt : cur) + d) % 4 + 4) % 4;
  if (nxt >= 0) { cur = nxt; nxt = -1; hold = 0; }
  nxt = n; trS = T; tS[n] = T;
}
function toggleQR() {
  if (!qrOn) { qrOn = true; qT = 0; if (nxt >= 0) { cur = nxt; nxt = -1; hold = 0; } }
  else qrOn = false;
}
const act = () => { lastAct = performance.now(); document.body.classList.remove('idle'); };
addEventListener('mousemove', act); addEventListener('touchstart', act, { passive: true });
addEventListener('keydown', e => {
  act();
  // use physical key position (e.code) so it works with Thai keyboard layout too
  const c = e.code, k = e.key;
  if (c === 'KeyF' || k === 'f' || k === 'F') { if (!e.repeat) toggleFS(); }
  else if (c === 'KeyH' || k === 'h' || k === 'H') { if (!e.repeat) hudOn = !hudOn; }
  else if (c === 'Space' || k === ' ') { if (!e.repeat) toggleQR(); e.preventDefault(); }
  else if (c === 'ArrowRight' || k === 'ArrowRight') go(1);
  else if (c === 'ArrowLeft' || k === 'ArrowLeft') go(-1);
});
addEventListener('dblclick', () => toggleFS());
function toggleFS() {
  if (document.fullscreenElement) document.exitFullscreen();
  else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
}
addEventListener('resize', resize);

function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  T += dt;
  if (qrOn) qrE = Math.min(1, qrE + dt / 0.55); else qrE = Math.max(0, qrE - dt / 0.4);
  if (qrOn || qrE > 0) { qT += dt; hold += dt; }
  if (nxt < 0 && !qrOn && qrE <= 0 && T - tS[cur] - hold >= DURS[cur] - FADE) { nxt = (cur + 1) % 4; trS = T; tS[nxt] = T; }
  let wa = 1, wb = 0;
  if (nxt >= 0) {
    const f = Math.min(1, (T - trS) / FADE), e = f * f * (3 - 2 * f);
    wa = 1 - e; wb = e;
    if (f >= 1) { cur = nxt; nxt = -1; hold = 0; wa = 1; wb = 0; }
  }
  if (qrE > 0 && qrGeo) {
    const qa = qrE * qrE * (3 - 2 * qrE);
    clr(A); if (qa < 0.99) SC[cur](A, T - tS[cur]);
    clr(B); qrScene(B, qT);
    compose(T, 1 - qa, true, qa);
  } else {
    clr(A); SC[cur](A, T - tS[cur]);
    const hasB = nxt >= 0;
    if (hasB) { clr(B); SC[nxt](B, T - tS[nxt]); }
    compose(T, wa, hasB, wb);
  }
  if (hudOn && qrE < 0.5) {
    const idle = now - lastAct, al = idle < 3000 ? 1 : Math.max(0.15, 1 - (idle - 3000) / 1500);
    hudText('[F] fullscreen   [H] hide   [SPACE] ' + (qrOn ? 'close QR' : 'pay QR') + '   [<][>] scene ' + (cur + 1) + '/4', rows - 2, 0.55 * al, 0);
  }
  if (now - lastAct > 3000) document.body.classList.add('idle');
  draw();
  requestAnimationFrame(loop);
}
resize();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(resize);
requestAnimationFrame(loop);
})();