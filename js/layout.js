// Obstacle grid for furniture placement, after california-firefly v5/v6: the subject (Oʻahu), dense glow, label ink
// and panels already placed are hard; neighbour land (Molokaʻi) is not. Each panel takes the free box nearest its
// anchor, as large as the open water there allows.

export class Obstacles {
  constructor(frame, cell = 10) {
    this.f = frame; this.c = cell;
    this.w = Math.ceil(frame.w / cell); this.h = Math.ceil(frame.h / cell);
    this.hard = new Uint8Array(this.w * this.h);
    this.glow = new Float32Array(this.w * this.h);
    this.land = new Uint8Array(this.w * this.h);
    this.ink = new Uint8Array(this.w * this.h);   // labels and panels only: what callouts must not cover
    this.sat = null; this.satInk = null;
  }

  cellOf(x, y) { return [Math.floor((x - this.f.x) / this.c), Math.floor((y - this.f.y) / this.c)]; }

  markBox(x0, y0, x1, y1, pad = 0) {
    const [a, b] = this.cellOf(x0 - pad, y0 - pad), [c, d] = this.cellOf(x1 + pad, y1 + pad);
    for (let j = Math.max(b, 0); j <= Math.min(d, this.h - 1); j++)
      for (let i = Math.max(a, 0); i <= Math.min(c, this.w - 1); i++) this.hard[j * this.w + i] = this.ink[j * this.w + i] = 1;
    this.sat = this.satInk = null;
  }

  dilate(mask, r) {
    const out = new Uint8Array(mask.length);
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      if (!mask[j * this.w + i]) continue;
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        const ii = i + di, jj = j + dj;
        if (ii >= 0 && jj >= 0 && ii < this.w && jj < this.h && di * di + dj * dj <= r * r) out[jj * this.w + ii] = 1;
      }
    }
    return out;
  }

  addMask(mask, r) { const d = this.dilate(mask, r); for (let i = 0; i < d.length; i++) this.hard[i] |= d[i]; this.sat = null; }

  table(ink = false) {
    if (ink ? this.satInk : this.sat) return ink ? this.satInk : this.sat;
    const m = ink ? this.ink : this.hard, W = this.w + 1, s = new Int32Array(W * (this.h + 1));
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++)
      s[(j + 1) * W + i + 1] = m[j * this.w + i] + s[j * W + i + 1] + s[(j + 1) * W + i] - s[j * W + i];
    return ink ? (this.satInk = s) : (this.sat = s);
  }

  // hard (or, with ink, label/panel) cells inside the canvas-px box
  count(x0, y0, x1, y1, ink = false) {
    const [a, b] = this.cellOf(x0, y0), [c, d] = this.cellOf(x1 - 1e-6, y1 - 1e-6);
    if (a < 0 || b < 0 || c >= this.w || d >= this.h) return Infinity;
    const s = this.table(ink), W = this.w + 1;
    return s[(d + 1) * W + c + 1] - s[b * W + c + 1] - s[(d + 1) * W + a] + s[b * W + a];
  }

  lineHitsInk(x0, y0, x1, y1) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (this.c / 2));
    for (let t = 0; t <= n; t++) {
      const [i, j] = this.cellOf(x0 + (x1 - x0) * t / n, y0 + (y1 - y0) * t / n);
      if (i >= 0 && j >= 0 && i < this.w && j < this.h && this.ink[j * this.w + i]) return true;
    }
    return false;
  }

  markLine(x0, y0, x1, y1) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (this.c / 2));
    for (let t = 0; t <= n; t++) {
      const [i, j] = this.cellOf(x0 + (x1 - x0) * t / n, y0 + (y1 - y0) * t / n);
      if (i >= 0 && j >= 0 && i < this.w && j < this.h) this.ink[j * this.w + i] = 1;
    }
    this.satInk = null;
  }

  sumGlow(x0, y0, x1, y1) {
    const [a, b] = this.cellOf(x0, y0), [c, d] = this.cellOf(x1, y1);
    let t = 0, l = 0, n = 0;
    for (let j = Math.max(b, 0); j <= Math.min(d, this.h - 1); j++)
      for (let i = Math.max(a, 0); i <= Math.min(c, this.w - 1); i++) { t += this.glow[j * this.w + i]; l += this.land[j * this.w + i]; n++; }
    return { glow: t, land: l, n, out: (a < 0 || b < 0 || c >= this.w || d >= this.h) };
  }

  // free box of size w x h nearest the anchor point (ax, ay) = where the box's (hx, hy) handle should sit,
  // handle in 0..1 of the box (0,0 = top-left). Search limited to an optional region.
  place(w, h, ax, ay, hx = 0, hy = 0, region = null, margin = 0) {
    const f = this.f, step = this.c / 2;
    const r = region || { x0: f.x, y0: f.y, x1: f.x + f.w, y1: f.y + f.h };
    let best = null, bd = Infinity;
    for (let y = r.y0 + margin; y + h <= r.y1 - margin; y += step) {
      for (let x = r.x0 + margin; x + w <= r.x1 - margin; x += step) {
        const d = Math.hypot(x + hx * w - ax, y + hy * h - ay);
        if (d >= bd) continue;
        if (this.count(x, y, x + w, y + h) === 0) { bd = d; best = { x, y, w, h }; }
      }
    }
    return best;
  }

  // free horizontal run from x0 rightwards over the band y0..y1 (canvas px)
  runRight(x0, y0, y1, xmax) {
    const [a, b] = this.cellOf(x0, y0), [, d] = this.cellOf(x0, y1);
    let i = a;
    outer: for (; i < this.w; i++) {
      for (let j = Math.max(b, 0); j <= Math.min(d, this.h - 1); j++) if (this.hard[j * this.w + i]) break outer;
      if (this.f.x + (i + 1) * this.c >= xmax) { i++; break; }
    }
    return Math.min(this.f.x + i * this.c, xmax) - x0;
  }
}
