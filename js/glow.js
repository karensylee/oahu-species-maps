// Firefly site glow, ported from build/glow.py: five log classes, each an aura + halo + core Gaussian whose peak
// equals its weight, summed as light energy and tone-mapped with 1 - exp(-gain * E), then screened onto the relief.

export const CLASSES = [[1, 1], [2, 4], [5, 19], [20, 99], [100, Infinity]];
export const CLASS_LABELS = ['1', '2–4', '5–19', '20–99', '100+'];
export const OLD_DOT = [0x6f / 255, 0x86 / 255, 0xa0 / 255];
const SHEET_TO_CANVAS = 3000 / 10800;   // poster sigmas are 300 dpi sheet px on a 36 in sheet

export function siteClass(n) {
  for (let k = 0; k < CLASSES.length; k++) if (n >= CLASSES[k][0] && n <= CLASSES[k][1]) return k;
  return 0;
}

export const hexRGB = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

export function classColor(k, glow) {
  const [a, b, c] = glow.map(hexRGB), t = k / (CLASSES.length - 1);
  const mix = (p, q, u) => p.map((v, i) => v + (q[i] - v) * u);
  return t <= 0.5 ? mix(a, b, t / 0.5) : mix(b, c, (t - 0.5) / 0.5);
}

// [sigma in canvas px, weight] for aura, halo, core (poster sigmas x SHEET_TO_CANVAS)
export function tiers(k) {
  const n = 1 + 1.5 * k;
  return [[45 + 10 * n, 0.012 + 0.006 * n], [12 + 2.4 * n, 0.09 + 0.04 * n], [3.6 + 0.5 * n, 0.85 + 0.12 * n]]
    .map(([s, w]) => [s * SHEET_TO_CANVAS, w]);
}

function boxes(sigma) {
  const wIdeal = Math.sqrt(12 * sigma * sigma / 3 + 1);
  let wl = Math.floor(wIdeal); if (wl % 2 === 0) wl--;
  const m = Math.round((12 * sigma * sigma - 3 * wl * wl - 12 * wl - 9) / (-4 * wl - 4));
  return [0, 1, 2].map(i => ((i < m ? wl : wl + 2) - 1) / 2);
}

function boxH(src, dst, w, h, r) {
  const iarr = 1 / (r + r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let x = 0; x <= Math.min(r, w - 1); x++) acc += src[row + x];
    for (let x = 0; x < w; x++) {
      dst[row + x] = acc * iarr;
      const add = x + r + 1, sub = x - r;
      if (add < w) acc += src[row + add];
      if (sub >= 0) acc -= src[row + sub];
    }
  }
}

function boxV(src, dst, w, h, r) {
  const iarr = 1 / (r + r + 1);
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = 0; y <= Math.min(r, h - 1); y++) acc += src[y * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = acc * iarr;
      const add = y + r + 1, sub = y - r;
      if (add < h) acc += src[add * w + x];
      if (sub >= 0) acc -= src[sub * w + x];
    }
  }
}

// zero-padded Gaussian (3 box passes); mass is conserved inside the grid
export function gaussBlur(a, w, h, sigma) {
  if (sigma < 0.35) return a;
  const tmp = new Float32Array(a.length);
  for (const r of boxes(sigma)) {
    if (r < 1) continue;
    boxH(a, tmp, w, h, r);
    boxV(tmp, a, w, h, r);
  }
  return a;
}

function splat(arr, w, h, x, y, v) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
  const put = (xi, yi, q) => { if (xi >= 0 && yi >= 0 && xi < w && yi < h) arr[yi * w + xi] += v * q; };
  put(x0, y0, (1 - fx) * (1 - fy)); put(x0 + 1, y0, fx * (1 - fy)); put(x0, y0 + 1, (1 - fx) * fy); put(x0 + 1, y0 + 1, fx * fy);
}

// pts: [{x, y, k}] in frame px (recent sites only). Returns Float32 RGB energy, length w*h*3.
export function glowEnergy(pts, w, h, glow) {
  const E = new Float32Array(w * h * 3);
  const levels = [4, 2, 1];  // aura on a 1/4 grid, halo on 1/2, core at full resolution
  for (let t = 0; t < 3; t++) {
    const f = levels[t], gw = Math.ceil(w / f) + 1, gh = Math.ceil(h / f) + 1;
    const acc = [new Float32Array(gw * gh), new Float32Array(gw * gh), new Float32Array(gw * gh)];
    for (let k = 0; k < CLASSES.length; k++) {
      const sel = pts.filter(p => p.k === k);
      if (!sel.length) continue;
      const [sig, wt] = tiers(k)[t], s = sig / f;
      const g = new Float32Array(gw * gh);
      for (const p of sel) splat(g, gw, gh, p.x / f, p.y / f, 1);
      gaussBlur(g, gw, gh, s);
      const col = classColor(k, glow), m = wt * 2 * Math.PI * s * s;
      for (let i = 0; i < g.length; i++) if (g[i]) { const v = g[i] * m; acc[0][i] += v * col[0]; acc[1][i] += v * col[1]; acc[2][i] += v * col[2]; }
    }
    for (let y = 0; y < h; y++) {
      const gy = y / f, y0 = Math.floor(gy), fy = gy - y0;
      for (let x = 0; x < w; x++) {
        const gx = x / f, x0 = Math.floor(gx), fx = gx - x0, i = y0 * gw + x0;
        const o = (y * w + x) * 3;
        for (let c = 0; c < 3; c++) {
          const a = acc[c];
          const v = f === 1 ? a[i] : (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + gw] * (1 - fx) + a[i + gw + 1] * fx) * fy;
          E[o + c] += v;
        }
      }
    }
  }
  return E;
}

// one orb for the key, drawn with the map's own kernels into a small RGBA canvas (black background, screen it on)
export function orbCanvas(k, glow, gain, size) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d'), img = ctx.createImageData(size, size), col = classColor(k, glow);
  const t = tiers(k), mid = size / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r2 = (x + 0.5 - mid) ** 2 + (y + 0.5 - mid) ** 2;
    let e = 0; for (const [s, w] of t) e += w * Math.exp(-r2 / (2 * s * s));
    const u = Math.min(Math.sqrt(r2) / mid, 1); e *= 1 - u * u * (3 - 2 * u);  // fade to the swatch edge
    const o = (y * size + x) * 4;
    for (let ch = 0; ch < 3; ch++) img.data[o + ch] = 255 * (1 - Math.exp(-gain * e * col[ch]));
    img.data[o + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
