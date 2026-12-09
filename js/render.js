import { toUTM, fromUTM, convergence } from './utm.js';
import { glowEnergy, siteClass, classColor, orbCanvas, CLASS_LABELS, OLD_DOT, hexRGB } from './glow.js';
import { Obstacles } from './layout.js';

// Sheet: 36 x 22.5 in at 83.3 dpi (3000 x 1875). The map frame holds the poster's 44 m/px relief, scaled to fit.
export const W = 3000, H = 1875;
const FR = { x: 38, y: 38, w: 2924, h: 1779 };
const BASE_PX = 2633, X0 = 566200, Y0 = 2411100;
const MPP = 44 * BASE_PX / FR.w;                    // metres per canvas px (39.6)
const SCALE = Math.round(MPP / (0.0254 * 36 / W));  // 1:130,000 at 36 in wide
const GHOST_E = 655000;

const SANS = '"Noto Sans", system-ui, sans-serif', SERIF = '"EB Garamond", Georgia, serif';
const BG = '#070B12', FRAME = '#34485E', INK = '#EEF3F7', INK2 = '#AFC0CF', INK3 = '#7C8FA2', RULE = '#2A3A4C';
const PANEL = 'rgba(6,11,19,0.86)', PANEL_EDGE = 'rgba(126,160,196,0.32)', WATER = '#8FB4D6';
const GAP = 24;  // furniture spacing, canvas px

const RANGES = [
  ['Waiʻanae Range', [-158.205, 21.545], [-158.075, 21.395]],
  ['Koʻolau Range', [-157.985, 21.600], [-157.775, 21.390]],
];
const PLACES = [
  ['Honolulu', -157.858, 21.305, 'town'],
  ['Kailua', -157.739, 21.397, 'town'],
  ['Haleʻiwa', -158.104, 21.593, 'town'],
  ['Puʻuloa', -157.972, 21.360, 'water'],
  ['Kāneʻohe Bay', -157.805, 21.462, 'water'],
];
const PEAK = ['Kaʻala', '1,220 m', -158.1456, 21.5069];
export const GAZETTEER = [
  ['Honolulu', -157.858, 21.305], ['Waikīkī', -157.829, 21.277], ['Mānoa', -157.80, 21.31], ['Kailua', -157.74, 21.40],
  ['Kāneʻohe', -157.80, 21.41], ['Kahuku', -157.95, 21.68], ['Lāʻie', -157.925, 21.645], ['Haleʻiwa', -158.10, 21.59],
  ['Waialua', -158.13, 21.575], ['Wahiawā', -158.02, 21.50], ['Mililani', -158.015, 21.45], ['Pearl City', -157.97, 21.40],
  ['ʻAiea', -157.93, 21.385], ['Waipahu', -158.01, 21.385], ['Kapolei', -158.08, 21.335], ['ʻEwa Beach', -158.01, 21.315],
  ['Nānākuli', -158.155, 21.39], ['Waiʻanae', -158.19, 21.44], ['Mākaha', -158.215, 21.47], ['Kaʻena Point', -158.277, 21.574],
  ['Hawaiʻi Kai', -157.70, 21.29], ['Makapuʻu', -157.65, 21.31], ['Waimānalo', -157.71, 21.345], ['Kualoa', -157.84, 21.52],
  ['Punaluʻu', -157.89, 21.58], ['Sunset Beach', -158.04, 21.675], ['Mōkapu', -157.75, 21.45], ['Kāhala', -157.78, 21.27],
  ['Lēʻahi', -157.805, 21.262], ['Kalihi', -157.87, 21.335], ['Tantalus', -157.82, 21.33], ['Pālolo', -157.77, 21.30],
  ['Hauʻula', -157.91, 21.61], ['Kaʻaʻawa', -157.85, 21.555], ['Kahaluʻu', -157.84, 21.46], ['Mokulēʻia', -158.20, 21.58],
  ['Schofield', -158.06, 21.49], ['Kunia', -158.06, 21.46], ['Kaʻala', -158.1456, 21.5069], ['Puʻuloa', -157.97, 21.36],
];

export const toPx = (lon, lat) => { const [e, n] = toUTM(lon, lat); return [FR.x + (e - X0) / MPP, FR.y + (Y0 - n) / MPP]; };
const pxToLL = (x, y) => fromUTM(X0 + (x - FR.x) * MPP, Y0 - (y - FR.y) * MPP);
const fmt = n => n.toLocaleString('en-US');
const pct = (v, d = 0) => `${(v * 100).toFixed(d)}%`;

export function sampleGrid(grid, lon, lat) {
  const [e, n] = toUTM(lon, lat);
  const i = Math.floor((e - X0) / grid.cell), j = Math.floor((Y0 - n) / grid.cell);
  if (i < 0 || j < 0 || i >= grid.cols || j >= grid.rows) return { z: null, cls: 0 };
  const k = j * grid.cols + i;
  return { z: grid.z[k], cls: grid.cls[k] };
}

// ---------- text helpers ----------
function font(ctx, f) { ctx.font = f; }
function spacedWidth(ctx, s, sp) { let w = 0; for (const ch of s) w += ctx.measureText(ch).width; return w + sp * Math.max([...s].length - 1, 0); }
function drawSpaced(ctx, s, x, y, sp, mode) {
  for (const ch of s) { mode === 'stroke' ? ctx.strokeText(ch, x, y) : ctx.fillText(ch, x, y); x += ctx.measureText(ch).width + sp; }
}
// white core over a black outline, the California label treatment
function halo(ctx, s, x, y, { fill = INK, lw = 5, sp = 0, alpha = 1, outline = 'rgba(0,0,0,0.92)' } = {}) {
  ctx.save(); ctx.globalAlpha = alpha; ctx.lineJoin = 'round'; ctx.miterLimit = 2;
  ctx.strokeStyle = outline; ctx.lineWidth = lw;
  if (sp) { const a = ctx.textAlign; ctx.textAlign = 'left'; const w = spacedWidth(ctx, s, sp);
    const x0 = a === 'center' ? x - w / 2 : a === 'right' ? x - w : x;
    drawSpaced(ctx, s, x0, y, sp, 'stroke'); ctx.fillStyle = fill; drawSpaced(ctx, s, x0, y, sp, 'fill'); }
  else { ctx.strokeText(s, x, y); ctx.fillStyle = fill; ctx.fillText(s, x, y); }
  ctx.restore();
}

function wrap(ctx, text, widthAt) {
  const words = text.split(/\s+/).filter(Boolean), rows = [];
  let i = 0;
  while (i < words.length) {
    const maxW = widthAt(rows.length);
    if (maxW == null) return { rows, rest: words.slice(i) };
    let line = [words[i]], j = i + 1;
    while (j < words.length && ctx.measureText([...line, words[j]].join(' ')).width <= maxW) line.push(words[j++]);
    rows.push({ words: line, width: maxW });
    i = j;
  }
  return { rows, rest: [] };
}

function drawJustified(ctx, row, x, y, last) {
  const ws = row.words.map(w => ctx.measureText(w).width), sum = ws.reduce((a, b) => a + b, 0);
  const space = ctx.measureText(' ').width, gaps = row.words.length - 1;
  let g = gaps ? (row.width - sum) / gaps : 0;
  if (last || g > space * 2.2 || g < space * 0.8) g = space;
  let cx = x;
  row.words.forEach((w, i) => { ctx.fillText(w, cx, y); cx += ws[i] + g; });
}

function panelBox(ctx, b) {
  ctx.save(); ctx.fillStyle = PANEL; ctx.fillRect(b.x, b.y, b.w, b.h);
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1.5; ctx.strokeRect(b.x + 0.75, b.y + 0.75, b.w - 1.5, b.h - 1.5); ctx.restore();
}

function header(ctx, s, x, y) {
  font(ctx, `500 22px ${SANS}`); ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  drawSpaced(ctx, s, x, y, 3.2, 'fill');
}

// ---------- model statistics ----------
export function stats(model, grid, index) {
  const recent = model.sites.filter(s => s[3] > 0);
  let land = 0, above = 0, off = 0;
  const elev = [];
  for (const s of recent) {
    const g = sampleGrid(grid, s[0], s[1]);
    if (g.cls === 1 && g.z != null) { land++; const z = Math.max(g.z, 0); elev.push(z); if (z > 300) above++; } else off++;
  }
  const bands = index.grid.hyp_bands_m, hyp = index.grid.hyp_share;
  const landAbove = bands.slice(0, -1).reduce((a, b, i) => a + (b >= 300 ? hyp[i] : 0), 0);
  const years = Object.keys(model.years.data).map(Number).sort((a, b) => a - b);
  const mapped = model.sites.reduce((a, s) => a + s[2], 0), nRecent = model.sites.reduce((a, s) => a + s[3], 0);
  elev.sort((a, b) => a - b);
  return {
    mapped, nRecent, nEarly: mapped - nRecent, sites: model.sites.length, sitesRecent: recent.length,
    yMin: years[0], yMax: years[years.length - 1], elev, offshore: off,
    share_sites_above_300m: land ? above / land : 0, share_land_above_300m: landAbove,
    share_sites_offshore: recent.length ? off / recent.length : 0,
    medianSite: elev.length ? elev[Math.floor(elev.length / 2)] : null,
  };
}

function fillTemplate(t, st) {
  return t.replace(/\{(\w+)(?::\.(\d)%)?\}/g, (m, k, d) => (k in st ? (d != null ? pct(st[k], +d) : String(st[k])) : m));
}

// ---------- main ----------
export async function render(canvas, model, assets, onStep = () => {}) {
  const { base, grid, index } = assets;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  canvas.width = W; canvas.height = H;
  const st = stats(model, grid, index);
  const tick = async s => { onStep(s); await new Promise(r => setTimeout(r, 0)); };

  ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
  ctx.drawImage(base, FR.x, FR.y, FR.w, FR.h);

  // sites -> frame px
  const pts = [], old = [];
  for (const s of model.sites) {
    const [x, y] = toPx(s[0], s[1]);
    if (x < FR.x - 60 || y < FR.y - 60 || x > FR.x + FR.w + 60 || y > FR.y + FR.h + 60) continue;
    if (s[3] > 0) pts.push({ x: x - FR.x, y: y - FR.y, k: siteClass(s[3]), s });
    else old.push([x, y]);
  }
  ctx.fillStyle = `rgba(${OLD_DOT.map(v => Math.round(v * 255)).join(',')},0.75)`;
  for (const [x, y] of old) { ctx.beginPath(); ctx.arc(x, y, 1.7, 0, 7); ctx.fill(); }

  await tick(`Lighting ${fmt(pts.length)} sites…`);
  const E = glowEnergy(pts, FR.w, FR.h, model.glow);
  const img = ctx.getImageData(FR.x, FR.y, FR.w, FR.h), d = img.data, gain = model.glowGain || 1.5;
  const ob = new Obstacles(FR, 10);
  const gsum = new Float32Array(ob.w * ob.h), gcnt = new Uint16Array(ob.w * ob.h);
  for (let y = 0, p = 0; y < FR.h; y++) {
    const row = Math.floor(y / ob.c) * ob.w;
    for (let x = 0; x < FR.w; x++, p++) {
      let gmax = 0;
      for (let c = 0; c < 3; c++) {
        const g = 1 - Math.exp(-gain * E[p * 3 + c]);
        if (g > gmax) gmax = g;
        const b = d[p * 4 + c] / 255;
        d[p * 4 + c] = 255 * (1 - (1 - b) * (1 - g));
      }
      const k = row + Math.floor(x / ob.c); gsum[k] += gmax; gcnt[k]++;
    }
  }
  ctx.putImageData(img, FR.x, FR.y);
  await tick('Placing the map furniture…');

  // obstacle grid: Oʻahu land and dense glow are hard; Molokaʻi is not
  const landM = new Uint8Array(ob.w * ob.h), glowM = new Uint8Array(ob.w * ob.h);
  for (let j = 0; j < ob.h; j++) for (let i = 0; i < ob.w; i++) {
    const k = j * ob.w + i;
    ob.glow[k] = gsum[k] / Math.max(gcnt[k], 1);
    const cx = FR.x + (i + 0.5) * ob.c, cy = FR.y + (j + 0.5) * ob.c;
    const e = X0 + (cx - FR.x) * MPP, n = Y0 - (cy - FR.y) * MPP;
    const gi = Math.floor((e - X0) / grid.cell), gj = Math.floor((Y0 - n) / grid.cell);
    const cls = gi >= 0 && gj >= 0 && gi < grid.cols && gj < grid.rows ? grid.cls[gj * grid.cols + gi] : 0;
    if (cls === 1) { landM[k] = 1; ob.land[k] = 1; }
  }
  // glow density over ~18 px (California rule: isolated lights may be covered, dense glow may not)
  for (let j = 0; j < ob.h; j++) for (let i = 0; i < ob.w; i++) {
    let s = 0, n = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= ob.w || jj >= ob.h) continue; s += ob.glow[jj * ob.w + ii]; n++;
    }
    if (s / n > 0.2) glowM[j * ob.w + i] = 1;
  }
  ob.addMask(landM, 3);
  ob.addMask(glowM, 2);

  drawRanges(ctx, ob);
  drawPlaces(ctx, ob);

  const glowMid = classColor(2, model.glow).map(v => Math.round(v * 255));
  const accent = `rgb(${glowMid.join(',')})`;

  const card = await placeSpeciesCard(ctx, ob, model, assets.photo);
  const yrBox = placeChart(ctx, ob, card, 'years', model, st, index, accent);
  placeChart(ctx, ob, null, 'elev', model, st, index, accent, { x: FR.x + FR.w * 0.56, y: FR.y + 30, hx: 0.5 })
    || placeChart(ctx, ob, yrBox || card, 'elev', model, st, index, accent);
  placeTitleBlock(ctx, ob, model, st);
  placeKey(ctx, ob, model, st);
  placeCallouts(ctx, ob, model, grid, accent);
  placeOcean(ctx, ob);
  drawFrame(ctx, model, st);
  return st;
}

// ---------- map labels ----------
function drawRanges(ctx, ob) {
  font(ctx, `italic 500 30px ${SERIF}`);
  for (const [name, a, b] of RANGES) {
    const [x0, y0] = toPx(...a), [x1, y1] = toPx(...b);
    const ang = Math.atan2(y1 - y0, x1 - x0), len = Math.hypot(x1 - x0, y1 - y0);
    const sp = 9, w = spacedWidth(ctx, name, sp);
    let best = null;
    for (const t of [0.5, 0.38, 0.62, 0.3, 0.7]) {
      const cx = x0 + (x1 - x0) * t, cy = y0 + (y1 - y0) * t;
      const r = Math.max(w, 30) / 2;
      const g = ob.sumGlow(cx - r * Math.abs(Math.cos(ang)) - 15, cy - r * Math.abs(Math.sin(ang)) - 15,
        cx + r * Math.abs(Math.cos(ang)) + 15, cy + r * Math.abs(Math.sin(ang)) + 15);
      const score = g.glow / Math.max(g.n, 1);
      if (!best || score < best.score) best = { cx, cy, score };
    }
    if (w > len * 1.15 || best.score > 0.3) continue;
    ctx.save(); ctx.translate(best.cx, best.cy); ctx.rotate(ang);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    halo(ctx, name, 0, 0, { fill: '#C9D6E2', sp, lw: 4, alpha: 0.78 });
    ctx.restore();
  }
}

function drawPlaces(ctx, ob) {
  const offsets = [[14, 0, 'left'], [-14, 0, 'right'], [0, -22, 'center'], [0, 30, 'center']];
  for (const [name, lon, lat, kind] of PLACES) {
    const [x, y] = toPx(lon, lat);
    if (kind === 'water') {
      font(ctx, `italic 400 28px ${SERIF}`);
      const w = ctx.measureText(name).width, g = ob.sumGlow(x - w / 2, y - 18, x + w / 2, y + 10);
      if (g.glow / Math.max(g.n, 1) > 0.35) continue;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      halo(ctx, name, x, y, { fill: WATER, lw: 4, alpha: 0.9 });
      ob.markBox(x - w / 2, y - 16, x + w / 2, y + 12, 6);
      continue;
    }
    font(ctx, `400 25px ${SANS}`);
    const w = ctx.measureText(name).width;
    let best = null;
    for (const [dx, dy, al] of offsets) {
      const bx = al === 'left' ? x + dx : al === 'right' ? x + dx - w : x - w / 2;
      const by = y + dy - 12;
      const g = ob.sumGlow(bx, by - 8, bx + w, by + 22);
      const s = g.glow / Math.max(g.n, 1) + (g.out ? 9 : 0);
      if (!best || s < best.s) best = { s, dx, dy, al, bx, by };
    }
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.stroke(); ctx.fill();
    ctx.textAlign = best.al; ctx.textBaseline = 'middle';
    halo(ctx, name, x + best.dx, y + best.dy, { lw: 5 });
    ob.markBox(best.bx, best.by - 4, best.bx + w, best.by + 26, 4);
  }
  const [px, py] = toPx(PEAK[2], PEAK[3]);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(px, py - 7); ctx.lineTo(px + 6.5, py + 5); ctx.lineTo(px - 6.5, py + 5); ctx.closePath(); ctx.stroke(); ctx.fill();
  font(ctx, `400 24px ${SANS}`); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  const up = PEAK[0].toUpperCase();
  halo(ctx, up, px, py - 40, { sp: 5, lw: 5 });
  font(ctx, `400 19px ${SANS}`); halo(ctx, PEAK[1], px, py - 17, { fill: INK2, lw: 4 });
  ob.markBox(px - 70, py - 66, px + 70, py + 8, 4);
}

// ---------- right column ----------
async function placeSpeciesCard(ctx, ob, m, photo) {
  for (const w of [880, 800, 720, 640]) {
    const pad = 24, iw = w - 2 * pad, ih = photo ? Math.round(iw * 0.62) : 0;
    font(ctx, `500 80px ${SERIF}`);
    const nameW = ctx.measureText(m.hawaiian).width;
    font(ctx, `400 31px ${SERIF}`);
    const engTxt = m.english ? `${m.english}  ·  ` : '', sci = m.scientific === m.hawaiian ? '' : m.scientific;
    const subW = ctx.measureText(engTxt + sci).width;
    const inline = nameW + 26 + subW <= iw;
    font(ctx, `400 21px ${SANS}`);
    const status = wrap(ctx, m.status, () => iw).rows;
    const h = pad + ih + (photo ? 30 : 0) + 74 + (inline ? 0 : 44) + 14 + status.length * 29 + pad;
    const b = ob.place(w, h, FR.x + FR.w - 30, FR.y + 30, 1, 0, null, 20);
    if (!b) continue;
    panelBox(ctx, b);
    let y = b.y + pad;
    if (photo) {
      const r = Math.max(iw / photo.width, ih / photo.height), sw = iw / r, sh = ih / r;
      ctx.drawImage(photo, (photo.width - sw) / 2, (photo.height - sh) / 2, sw, sh, b.x + pad, y, iw, ih);
      y += ih + 22;
      font(ctx, `400 15px ${SANS}`); ctx.fillStyle = INK3; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
      let credit = m.photo.credit;
      while (ctx.measureText(credit).width > iw && credit.length > 20) credit = credit.slice(0, -2);
      ctx.fillText(credit === m.photo.credit ? credit : credit + '…', b.x + w - pad, y);
      y += 8;
    }
    y += 66;
    ctx.textAlign = 'left'; font(ctx, `500 80px ${SERIF}`); ctx.fillStyle = INK; ctx.fillText(m.hawaiian, b.x + pad, y);
    let sx = b.x + pad + nameW + 26;
    if (!inline) { y += 44; sx = b.x + pad; }
    font(ctx, `400 31px ${SERIF}`); ctx.fillStyle = INK2;
    const engW = ctx.measureText(engTxt).width; ctx.fillText(engTxt, sx, y);
    font(ctx, `italic 400 31px ${SERIF}`); ctx.fillText(sci, sx + engW, y);
    y += 14;
    font(ctx, `400 21px ${SANS}`); ctx.fillStyle = INK2;
    for (const r of status) { y += 29; ctx.fillText(r.words.join(' '), b.x + pad, y); }
    ob.markBox(b.x, b.y, b.x + b.w, b.y + b.h, GAP);
    return b;
  }
  return null;
}

function placeChart(ctx, ob, above, kind, m, st, index, accent, anchor = null) {
  let h = kind === 'elev' ? 380 : 430;
  if (kind === 'years' && above) h = Math.max(380, Math.min(640, FR.y + FR.h - 30 - (above.y + above.h + GAP + 2)));
  for (const w of anchor ? [820, 760, 700] : [above ? above.w : 880, 760, 660]) {
    const ax = anchor ? anchor.x : above ? above.x + above.w : FR.x + FR.w - 30;
    const ay = anchor ? anchor.y : above ? above.y + above.h + GAP + 2 : FR.y + 30;
    const b = anchor ? ob.place(w, h, ax, ay, anchor.hx, 0, { x0: FR.x + FR.w * 0.3, y0: FR.y, x1: FR.x + FR.w, y1: FR.y + FR.h * 0.45 }, 20)
      : ob.place(w, h, ax, ay, 1, 0, null, 20);
    if (!b) continue;
    panelBox(ctx, b);
    (kind === 'elev' ? elevChart : yearChart)(ctx, b, m, st, index, accent);
    ob.markBox(b.x, b.y, b.x + b.w, b.y + b.h, GAP);
    return b;
  }
  return null;
}

function axisText(ctx, s, x, y, align = 'center', col = INK3) {
  font(ctx, `400 17px ${SANS}`); ctx.fillStyle = col; ctx.textAlign = align; ctx.fillText(s, x, y);
}

function elevChart(ctx, b, m, st, index, accent) {
  const pad = 24;
  header(ctx, 'HOW HIGH ON THE ISLAND', b.x + pad, b.y + pad + 20);
  font(ctx, `italic 400 21px ${SERIF}`); ctx.fillStyle = INK2; ctx.textAlign = 'left';
  ctx.fillText('Share of Oʻahu’s land, and of sites with records since 2000, in 50 m bands', b.x + pad, b.y + pad + 50);
  const bands = index.grid.hyp_bands_m, land = index.grid.hyp_share, nb = land.length;
  const counts = new Array(nb).fill(0);
  for (const z of st.elev) counts[Math.min(Math.floor(z / 50), nb - 1)]++;
  const tot = st.sitesRecent || 1, sites = counts.map(c => c / tot), offShare = st.offshore / tot;
  const hasSea = st.offshore > 0;
  const px0 = b.x + pad + 52 + (hasSea ? 66 : 0), px1 = b.x + b.w - pad - 10, py0 = b.y + pad + 82, py1 = b.y + b.h - pad - 66;
  const top = Math.max(0.1, ...land, ...sites, hasSea ? offShare : 0) * 1.08;
  const yv = v => py1 - v / top * (py1 - py0), bw = (px1 - px0) / nb;
  ctx.strokeStyle = RULE; ctx.lineWidth = 1;
  const stepT = top > 0.45 ? 0.2 : top > 0.22 ? 0.1 : 0.05;
  for (let t = stepT; t < top; t += stepT) {
    ctx.beginPath(); ctx.moveTo(px0, yv(t)); ctx.lineTo(px1, yv(t)); ctx.stroke();
    axisText(ctx, pct(t), px0 - 8, yv(t) + 6, 'right');
  }
  ctx.fillStyle = '#34475D';
  land.forEach((v, i) => ctx.fillRect(px0 + i * bw + 1, yv(v), bw - 2, py1 - yv(v)));
  ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = accent;
  ctx.beginPath(); ctx.moveTo(px0, py1);
  sites.forEach((v, i) => { ctx.lineTo(px0 + i * bw, yv(v)); ctx.lineTo(px0 + (i + 1) * bw, yv(v)); });
  ctx.lineTo(px1, py1); ctx.closePath(); ctx.fill(); ctx.restore();
  ctx.strokeStyle = accent; ctx.lineWidth = 2.5; ctx.beginPath();
  sites.forEach((v, i) => { const xa = px0 + i * bw; i ? ctx.lineTo(xa, yv(v)) : ctx.moveTo(xa, yv(v)); ctx.lineTo(xa + bw, yv(v)); });
  ctx.stroke();
  if (hasSea) {
    const sx = b.x + pad + 4;
    ctx.fillStyle = accent; ctx.globalAlpha = 0.85; ctx.fillRect(sx, yv(offShare), 46, py1 - yv(offShare)); ctx.globalAlpha = 1;
    axisText(ctx, 'at sea', sx + 23, py1 + 24);
  }
  ctx.strokeStyle = '#5B6E83'; ctx.beginPath(); ctx.moveTo(px0, py1 + 0.5); ctx.lineTo(px1, py1 + 0.5); ctx.stroke();
  for (let v = 0; v <= 1200; v += 200) axisText(ctx, fmt(v), px0 + v / 50 * bw, py1 + 24);
  axisText(ctx, 'metres above sea level', px1, py1 + 46, 'right');
  const landMed = medianBand(land) * 50;
  const marks = [[landMed, `median land ${fmt(Math.round(landMed))} m`, '#8EA3B8']];
  if (st.medianSite != null) marks.push([st.medianSite, `median site ${fmt(Math.round(st.medianSite))} m`, accent]);
  marks.sort((a, b2) => a[0] - b2[0]);
  marks.forEach(([v, s, col], i) => {
    const x = px0 + v / 50 * bw;
    ctx.strokeStyle = col; ctx.lineWidth = 1.2; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(x, py0 - 4 + i * 24); ctx.lineTo(x, py1); ctx.stroke(); ctx.setLineDash([]);
    const right = x + ctx.measureText(s).width + 12 < px1;
    axisText(ctx, s, x + (right ? 6 : -6), py0 - 8 + i * 24, right ? 'left' : 'right', col);
  });
  const ly = b.y + b.h - pad + 2;
  ctx.fillStyle = '#34475D'; ctx.fillRect(b.x + pad, ly - 14, 22, 14);
  axisText(ctx, 'share of Oʻahu’s land', b.x + pad + 32, ly, 'left', INK2);
  ctx.fillStyle = accent; ctx.fillRect(b.x + pad + 300, ly - 14, 22, 14);
  axisText(ctx, 'share of sites with records since 2000', b.x + pad + 332, ly, 'left', INK2);
}

function medianBand(share) {
  let c = 0;
  for (let i = 0; i < share.length; i++) { if (c + share[i] >= 0.5) return i + (0.5 - c) / share[i]; c += share[i]; }
  return share.length;
}

function yearChart(ctx, b, m, st, index, accent) {
  const pad = 24, data = m.years.data;
  header(ctx, 'RECORDS PER YEAR', b.x + pad, b.y + pad + 20);
  const yrs = Object.keys(data).map(Number);
  const yEnd = Math.max(...yrs), y0 = Math.max(Math.min(...yrs), yEnd - 44);
  const before = yrs.filter(y => y < y0).reduce((a, y) => a + data[y][0] + data[y][1], 0);
  const partial = m.partialYear === yEnd;
  font(ctx, `italic 400 21px ${SERIF}`); ctx.fillStyle = INK2; ctx.textAlign = 'left';
  const notes = [];
  if (before) notes.push(`${fmt(before)} earlier records not shown`);
  if (partial) notes.push(`faded bar: ${yEnd} to ${m.fetchedLabel} only`);
  const sub = m.years.note || (notes.length ? notes.join(' · ') : `All dated records, ${y0}–${yEnd}`);
  ctx.fillText(sub, b.x + pad, b.y + pad + 50);
  let extra = 0;
  if (m.years.note && notes.length) { font(ctx, `italic 400 18px ${SERIF}`); ctx.fillStyle = INK3; ctx.fillText(notes.join(' · '), b.x + pad, b.y + pad + 74); extra = 22; }
  const px0 = b.x + pad + 52, px1 = b.x + b.w - pad - 4, py0 = b.y + pad + 78 + extra, py1 = b.y + b.h - pad - 58;
  const n = yEnd - y0 + 1, bw = (px1 - px0) / n;
  let top = 1; for (let y = y0; y <= yEnd; y++) if (data[y]) top = Math.max(top, data[y][0] + data[y][1]);
  const nice = niceStep(top / 3); top = Math.ceil(top / nice) * nice;
  const yv = v => py1 - v / top * (py1 - py0);
  ctx.strokeStyle = RULE; ctx.lineWidth = 1;
  for (let t = nice; t <= top; t += nice) { ctx.beginPath(); ctx.moveTo(px0, yv(t)); ctx.lineTo(px1, yv(t)); ctx.stroke(); axisText(ctx, fmt(t), px0 - 8, yv(t) + 6, 'right'); }
  for (let y = y0; y <= yEnd; y++) {
    const v = data[y]; if (!v) continue;
    const x = px0 + (y - y0) * bw + bw * 0.12, ww = bw * 0.76;
    ctx.globalAlpha = partial && y === yEnd ? 0.45 : 1;
    ctx.fillStyle = accent; ctx.fillRect(x, yv(v[0]), ww, py1 - yv(v[0]));
    ctx.fillStyle = '#E8EEF4'; ctx.fillRect(x, yv(v[0] + v[1]), ww, yv(v[0]) - yv(v[0] + v[1]));
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#5B6E83'; ctx.beginPath(); ctx.moveTo(px0, py1 + 0.5); ctx.lineTo(px1, py1 + 0.5); ctx.stroke();
  const tickStep = n > 30 ? 10 : 5;
  for (let y = Math.ceil(y0 / tickStep) * tickStep; y <= yEnd; y += tickStep) axisText(ctx, String(y), px0 + (y - y0 + 0.5) * bw, py1 + 24);
  const ly = b.y + b.h - pad + 2;
  ctx.fillStyle = accent; ctx.fillRect(b.x + pad, ly - 14, 22, 14);
  axisText(ctx, m.years.label, b.x + pad + 32, ly, 'left', INK2);
  font(ctx, `400 17px ${SANS}`);
  const lx = b.x + pad + 60 + ctx.measureText(m.years.label).width;
  ctx.fillStyle = '#E8EEF4'; ctx.fillRect(lx, ly - 14, 22, 14);
  axisText(ctx, m.years.otherLabel, lx + 32, ly, 'left', INK2);
}

function niceStep(v) {
  const p = 10 ** Math.floor(Math.log10(Math.max(v, 1))), r = v / p;
  return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * p;
}

// ---------- title block: rows shaped to the open water at their own height (california-firefly v5 wrap_shaped) ----------
function placeTitleBlock(ctx, ob, m, st) {
  const x0 = FR.x + 56, maxW = 1240, minRow = 360;
  const story = (m.blurb ? fillTemplate(m.blurb, st) + ' ' : autoBlurb(m, st)) + dataSentence(m, st);
  for (const sc of [1, 0.93, 0.86, 0.8, 0.74]) {
    const ops = [];
    let y = FR.y + 40, ok = true;
    const run = (h) => ob.runRight(x0, y, y + h, x0 + maxW);
    // title: hawaiian name (large), "OF OʻAHU" (smaller), both spaced caps
    for (const [s, size, sp] of [[m.hawaiian.toUpperCase(), 150 * sc, 14 * sc], ['OF OʻAHU', 84 * sc, 12 * sc]]) {
      let fs = size;
      font(ctx, `300 ${fs}px ${SANS}`);
      const avail = run(fs * 1.02);
      let w = spacedWidth(ctx, s, sp);
      if (w > avail) { fs *= avail / w; font(ctx, `300 ${fs}px ${SANS}`); w = spacedWidth(ctx, s, sp * fs / size); }
      if (fs < size * 0.55) { ok = false; break; }
      ops.push({ t: 'title', s, fs, sp: sp * fs / size, y: y + fs * 0.86, w });
      y += fs * 1.04;
    }
    if (!ok) continue;
    y += 10;
    const ruleW = Math.min(run(4), Math.max(...ops.map(o => o.w)) + 20);
    ops.push({ t: 'rule', y, w: ruleW });
    y += 18;
    const sub = `Where people have recorded ${m.subject}, ${st.yMin}–${st.yMax}`;
    const subF = 38 * sc;
    font(ctx, `italic 400 ${subF}px ${SERIF}`);
    const subRows = wrap(ctx, sub, i => { const a = run(subF * 1.2 * (i + 1)); return a >= minRow ? a : null; });
    if (subRows.rest.length) continue;
    for (const r of subRows.rows) { y += subF * 1.2; ops.push({ t: 'sub', s: r.words.join(' '), fs: subF, y }); }
    y += 8;
    const fs = 28 * sc, lh = fs * 1.36;
    font(ctx, `400 ${fs}px ${SERIF}`);
    const sy = y;
    const rows = wrap(ctx, story, i => {
      const top = sy + i * lh + 6, a = ob.runRight(x0, top, top + lh, x0 + maxW);
      return a >= minRow && top + lh < FR.y + FR.h - 30 ? a - 10 : null;
    });
    if (rows.rest.length) continue;
    rows.rows.forEach((r, i) => ops.push({ t: 'story', r, fs, y: sy + (i + 1) * lh, last: i === rows.rows.length - 1 }));
    // draw
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    for (const o of ops) {
      if (o.t === 'title') { font(ctx, `300 ${o.fs}px ${SANS}`); halo(ctx, o.s, x0, o.y, { sp: o.sp, lw: 6 }); ob.markBox(x0, o.y - o.fs * 0.8, x0 + o.w, o.y + o.fs * 0.2, GAP); }
      else if (o.t === 'rule') { ctx.fillStyle = 'rgba(200,215,230,0.55)'; ctx.fillRect(x0, o.y, o.w, 2); }
      else if (o.t === 'sub') { font(ctx, `italic 400 ${o.fs}px ${SERIF}`); halo(ctx, o.s, x0, o.y, { fill: '#DDE6EE', lw: 5 }); ob.markBox(x0, o.y - o.fs, x0 + ctx.measureText(o.s).width, o.y + 8, GAP); }
      else {
        font(ctx, `400 ${o.fs}px ${SERIF}`);
        ctx.save(); ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = 4;
        ctx.fillStyle = 'rgba(0,0,0,0)';
        strokeJustified(ctx, o.r, x0, o.y, o.last); ctx.fillStyle = '#E4EBF1'; drawJustified(ctx, o.r, x0, o.y, o.last); ctx.restore();
        ob.markBox(x0, o.y - o.fs, x0 + o.r.width, o.y + 8, GAP);
      }
    }
    return;
  }
}

function strokeJustified(ctx, row, x, y, last) {
  const fill = ctx.fillText.bind(ctx); ctx.fillText = (s, a, b) => ctx.strokeText(s, a, b);
  drawJustified(ctx, row, x, y, last); ctx.fillText = fill;
}

function autoBlurb(m, st) {
  const name = m.hawaiian === m.scientific ? m.scientific : `${m.hawaiian}${m.english ? ` (${m.english})` : ''}, ${m.scientific},`;
  const parts = [`${name} as recorded on Oʻahu by the observers, surveys and collections that publish to GBIF.`];
  if (st.share_sites_offshore > 0.5) parts.push(`${pct(st.share_sites_offshore)} of the places it has been recorded since 2000 lie offshore.`);
  else if (st.share_sites_above_300m < 0.05) parts.push(`Its records keep to the coast and the lowlands: ${pct(st.share_sites_offshore)} of the places it has been recorded since 2000 lie offshore, and ${st.share_sites_above_300m ? `only ${pct(st.share_sites_above_300m, 1)} of those on land lie` : 'none of those on land lies'} above 300 m.`);
  else parts.push(`${pct(st.share_sites_above_300m)} of the places it has been recorded since 2000 lie above 300 m, against ${pct(st.share_land_above_300m)} of the island’s land.`);
  return parts.join(' ') + ' ';
}

function dataSentence(m, st) {
  const s = [`The map lights ${fmt(st.sitesRecent)} sites with ${fmt(st.nRecent)} records since 2000, each brighter where records stack up at one place.`];
  if (m.capped) s.push(`This live map was drawn from the first ${fmt(m.fetchedCount)} of ${fmt(m.total)} records GBIF returned.`);
  return s.join(' ');
}

// ---------- key ----------
function placeKey(ctx, ob, m, st) {
  const notes = [];
  if (m.blurred) {
    let n = `Not shown: ${fmt(m.blurred)} records whose location is blurred by more than 1 km`;
    if (m.blurredINat && m.protect) n += `, ${fmt(m.blurredINat)} of them iNaturalist sightings hidden to protect ${m.protect}`;
    else if (m.blurredINat) n += ` (${fmt(m.blurredINat)} from iNaturalist)`;
    notes.push(n + '.');
  }
  notes.push('A site is every record at one point (to ~11 m). Glow and size follow the records at that site since 2000.');
  for (const w of [1040, 960, 900]) {
    const pad = 26, slot = 92, scaleX = pad + 6 * slot + 30;
    font(ctx, `400 18px ${SANS}`);
    const noteRows = notes.flatMap(n => wrap(ctx, n, () => w - 2 * pad).rows);
    const h = pad + 26 + 116 + 18 + noteRows.length * 25 + pad;
    const b = ob.place(w, h, FR.x + 30, FR.y + FR.h - 30, 0, 1, null, 20)
      || ob.place(w, h, FR.x + FR.w / 2, FR.y + FR.h - 30, 0.5, 1, null, 20);
    if (!b) continue;
    panelBox(ctx, b);
    header(ctx, 'RECORDS AT A SITE, 2000 ONWARD', b.x + pad, b.y + pad + 18);
    const oy = b.y + pad + 34, osz = 84;
    for (let k = 0; k < 5; k++) {
      const c = orbCanvas(k, m.glow, m.glowGain || 1.5, osz);
      ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.drawImage(c, b.x + pad + k * slot + (slot - osz) / 2, oy); ctx.restore();
      axisText(ctx, CLASS_LABELS[k], b.x + pad + k * slot + slot / 2, oy + osz + 22, 'center', INK);
    }
    ctx.fillStyle = `rgb(${OLD_DOT.map(v => Math.round(v * 255)).join(',')})`;
    ctx.beginPath(); ctx.arc(b.x + pad + 5 * slot + slot / 2, oy + osz / 2, 3.2, 0, 7); ctx.fill();
    axisText(ctx, 'before 2000', b.x + pad + 5 * slot + slot / 2, oy + osz + 22, 'center', INK);
    font(ctx, `400 14px ${SANS}`); ctx.fillStyle = INK3; ctx.textAlign = 'center';
    ctx.fillText(`only (${fmt(st.nEarly)})`, b.x + pad + 5 * slot + slot / 2, oy + osz + 40);
    scaleBars(ctx, b.x + scaleX, oy + 18, b.x + w - pad);
    let ny = oy + osz + 48 + 18;
    ctx.fillStyle = RULE; ctx.fillRect(b.x + pad, ny - 22, w - 2 * pad, 1);
    font(ctx, `400 18px ${SANS}`); ctx.fillStyle = INK2; ctx.textAlign = 'left';
    for (const r of noteRows) { ctx.fillText(r.words.join(' '), b.x + pad, ny); ny += 25; }
    ob.markBox(b.x, b.y, b.x + b.w, b.y + b.h, GAP);
    return b;
  }
}

function scaleBars(ctx, x, y, xmax) {
  const pxKm = 1000 / MPP, pxMi = 1609.344 / MPP;
  const bar = (yy, unit, px, ticks) => {
    const len = px * ticks[ticks.length - 1];
    ctx.fillStyle = '#C9D6E2'; ctx.fillRect(x, yy, len, 4);
    ctx.fillStyle = '#0B121B';
    for (let i = 0; i < ticks.length - 1; i += 2) ctx.fillRect(x + ticks[i] * px + 1, yy + 1, (ticks[i + 1] - ticks[i]) * px - 2, 2);
    for (const t of ticks) { ctx.fillStyle = '#C9D6E2'; ctx.fillRect(x + t * px - 1, yy - 6, 2, 10); axisText(ctx, String(t), x + t * px, yy - 11, 'center', INK2); }
    axisText(ctx, unit, x + len + 16, yy + 6, 'left', INK2);
    return len;
  };
  const l1 = bar(y + 30, 'kilometres', pxKm, [0, 5, 10]);
  bar(y + 84, 'miles', pxMi, [0, 5]);
  font(ctx, `400 17px ${SANS}`);
  northArrow(ctx, Math.min(x + l1 + 16 + ctx.measureText('kilometres').width + 60, xmax - 34), y + 60);
}

function northArrow(ctx, cx, cy) {
  const [lon, lat] = pxToLL(cx, cy), rot = -convergence(lon, lat) * Math.PI / 180, L = 50;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
  ctx.fillStyle = 'rgba(155,208,248,0.18)'; ctx.beginPath(); ctx.arc(0, 0, 26, 0, 7); ctx.fill();
  ctx.strokeStyle = '#9BD0F8'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, 22, 0, 7); ctx.stroke();
  const tri = (pts, col) => { ctx.fillStyle = col; ctx.beginPath(); pts.forEach(([a, b2], i) => i ? ctx.lineTo(a, b2) : ctx.moveTo(a, b2)); ctx.closePath(); ctx.fill(); };
  tri([[0, -L], [-9, 0], [0, 0]], '#FFFFFF'); tri([[0, -L], [9, 0], [0, 0]], '#9BD0F8');
  tri([[0, L * 0.7], [-9, 0], [0, 0]], '#16263A'); tri([[0, L * 0.7], [9, 0], [0, 0]], '#09111C');
  ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, -L); ctx.lineTo(9, 0); ctx.lineTo(0, L * 0.7); ctx.lineTo(-9, 0); ctx.closePath(); ctx.stroke();
  font(ctx, `600 24px ${SANS}`); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  halo(ctx, 'N', 0, -L - 8, { lw: 4 });
  ctx.restore();
}

// ---------- hotspot callouts ----------
function hotspots(m, grid) {
  const sites = m.sites.filter(s => s[3] > 0);
  if (m.hotspots && m.hotspots.length) {
    return m.hotspots.map(h => {
      if (h.n) return { name: h.name, lon: h.lon, lat: h.lat, n: h.n };
      let best = null, bd = Infinity;
      for (const s of sites) { const dd = Math.hypot((s[0] - h.lon) * 103.6, (s[1] - h.lat) * 111); if (dd < bd) { bd = dd; best = s; } }
      if (!best || bd > 0.4) return null;
      return { name: h.name, lon: best[0], lat: best[1], n: best[2] };
    }).filter(Boolean).sort((a, b) => b.n - a.n)
      .filter((h, i, arr) => !arr.slice(0, i).some(o => Math.hypot((o.lon - h.lon) * 103.6, (o.lat - h.lat) * 111) < 2.5));
  }
  const out = [];
  for (const s of [...sites].sort((a, b) => b[3] - a[3])) {
    if (s[2] < 5 || out.length >= 4) break;
    if (out.some(o => Math.hypot((o.lon - s[0]) * 103.6, (o.lat - s[1]) * 111) < 5)) continue;
    let nm = null, nd = Infinity;
    for (const [name, lo, la] of GAZETTEER) { const dd = Math.hypot((lo - s[0]) * 103.6, (la - s[1]) * 111); if (dd < nd) { nd = dd; nm = name; } }
    const g = sampleGrid(grid, s[0], s[1]);
    out.push({ name: nd < 1.2 ? nm : `${g.cls === 1 ? 'near' : 'off'} ${nm}`, lon: s[0], lat: s[1], n: s[2] });
  }
  return out;
}

function placeCallouts(ctx, ob, m, grid, accent) {
  for (const h of hotspots(m, grid)) {
    const [x, y] = toPx(h.lon, h.lat);
    if (x < FR.x || y < FR.y || x > FR.x + FR.w || y > FR.y + FR.h) continue;
    const g = sampleGrid(grid, h.lon, h.lat);
    const l2 = `${fmt(h.n)} record${h.n === 1 ? '' : 's'}${g.cls === 1 && g.z != null ? ` · ${fmt(Math.max(0, Math.round(g.z / 10) * 10))} m` : ''}`;
    font(ctx, `600 25px ${SANS}`); const w1 = ctx.measureText(h.name).width;
    font(ctx, `italic 400 25px ${SERIF}`); const w2 = ctx.measureText(l2).width;
    const tw = Math.max(w1, w2), th = 56;
    let best = null;
    for (const r of [56, 90, 130, 170]) for (let a = 0; a < 16; a++) {
      const ang = a / 16 * 2 * Math.PI, ex = x + Math.cos(ang) * r, ey = y + Math.sin(ang) * r;
      const right = Math.cos(ang) >= -0.2;
      const bx = right ? ex + 6 : ex - 6 - tw, by = ey - th / 2;
      if (ob.count(bx - 4, by - 4, bx + tw + 4, by + th + 4, true) !== 0) continue;
      if (ob.lineHitsInk(x + Math.cos(ang) * 12, y + Math.sin(ang) * 12, ex, ey)) continue;
      const s = ob.sumGlow(bx, by, bx + tw, by + th);
      const score = s.glow / Math.max(s.n, 1) * 8 + s.land / Math.max(s.n, 1) * 0.15 + r / 150;
      if (!best || score < best.score) best = { score, bx, by, ex, ey, right };
    }
    if (!best) continue;
    const { bx, by, ex, ey, right } = best;
    const ux = ex - x, uy = ey - y, ul = Math.hypot(ux, uy);
    ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(x + ux / ul * 9, y + uy / ul * 9); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.strokeStyle = accent; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.textAlign = right ? 'left' : 'right'; ctx.textBaseline = 'alphabetic';
    const tx = right ? bx : bx + tw;
    font(ctx, `600 25px ${SANS}`); halo(ctx, h.name, tx, by + 22, { lw: 5 });
    font(ctx, `italic 400 25px ${SERIF}`); halo(ctx, l2, tx, by + 50, { fill: '#E9DFC9', lw: 5 });
    ob.markBox(bx, by, bx + tw, by + th, 14);
    ob.markLine(x, y, ex, ey);
  }
}

function placeOcean(ctx, ob) {
  font(ctx, `300 40px ${SANS}`);
  const s = 'PACIFIC   OCEAN', sp = 22, w = spacedWidth(ctx, s, sp);
  const b = ob.place(w + 40, 70, FR.x + FR.w * 0.42, FR.y + FR.h * 0.9, 0.5, 0.5, null, 20)
    || ob.place(w + 40, 70, FR.x + FR.w * 0.3, FR.y + FR.h * 0.5, 0.5, 0.5, null, 20);
  if (!b) return;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  halo(ctx, s, b.x + b.w / 2, b.y + b.h / 2, { fill: '#C4D3E0', sp, lw: 4, alpha: 0.85 });
  ob.markBox(b.x, b.y, b.x + b.w, b.y + b.h, 0);
}

// ---------- frame, graticule ticks, credits, signature ----------
function drawFrame(ctx, m, st) {
  ctx.strokeStyle = FRAME; ctx.lineWidth = 2; ctx.strokeRect(FR.x - 1, FR.y - 1, FR.w + 2, FR.h + 2);
  const findX = (lon, y) => { let a = FR.x, b = FR.x + FR.w; for (let i = 0; i < 40; i++) { const mid = (a + b) / 2; (pxToLL(mid, y)[0] < lon ? (a = mid) : (b = mid)); } return (a + b) / 2; };
  const findY = (lat, x) => { let a = FR.y, b = FR.y + FR.h; for (let i = 0; i < 40; i++) { const mid = (a + b) / 2; (pxToLL(x, mid)[1] > lat ? (a = mid) : (b = mid)); } return (a + b) / 2; };
  font(ctx, `400 16px ${SANS}`); ctx.fillStyle = INK3; ctx.strokeStyle = '#8EA3B8'; ctx.lineWidth = 1.5;
  for (let lon = -158.3; lon <= -157.45; lon += 0.1) {
    const xt = findX(lon, FR.y), xb = findX(lon, FR.y + FR.h);
    if (xt <= FR.x + 30 || xt >= FR.x + FR.w - 30) continue;
    ctx.beginPath(); ctx.moveTo(xt, FR.y); ctx.lineTo(xt, FR.y + 12); ctx.moveTo(xb, FR.y + FR.h); ctx.lineTo(xb, FR.y + FR.h - 12); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillText(`${(-lon).toFixed(1)}°W`, xt, FR.y - 12);
  }
  for (let lat = 21.2; lat <= 21.75; lat += 0.1) {
    const yl = findY(lat, FR.x), yr = findY(lat, FR.x + FR.w);
    if (yl <= FR.y + 30 || yl >= FR.y + FR.h - 30) continue;
    ctx.beginPath(); ctx.moveTo(FR.x, yl); ctx.lineTo(FR.x + 12, yl); ctx.moveTo(FR.x + FR.w, yr); ctx.lineTo(FR.x + FR.w - 12, yr); ctx.stroke();
    for (const [x, y, r] of [[FR.x - 14, yl, -Math.PI / 2], [FR.x + FR.w + 14, yr, Math.PI / 2]]) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(r); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(`${lat.toFixed(1)}°N`, 0, 0); ctx.restore();
    }
  }
  const srcs = Object.entries(m.sources || {}).sort((a, b) => b[1] - a[1]).map(([k]) => ({ eBird: 'eBird', iNaturalist: 'iNaturalist', other: 'surveys, museums and other datasets' })[k] || k);
  const l1 = `Records: GBIF.org (${m.fetchedLabel}) GBIF Occurrence Search, ${m.scientific}, Oʻahu window, ${fmt(m.total)} records (${srcs.join(', ')}); ${fmt(st.mapped)} mapped. ` +
    'Relief: USGS 3DEP 1/3″ DEM and NOAA NCEI Coastal Relief Model vol. 10, Hawaiʻi (2023).';
  const l2 = `${m.photo ? m.photo.credit + '.  ' : ''}UTM zone 4N, WGS 84 · 1:${fmt(Math.round(SCALE / 1000) * 1000)} at 36 × 22.5 in. Firefly style after John Nelson (Esri); layout after the California Firefly poster.`;
  ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = INK2;
  for (const [s, yy] of [[l1, H - 33], [l2, H - 11]]) {
    let fs = 18; font(ctx, `italic 400 ${fs}px ${SERIF}`);
    while (ctx.measureText(s).width > FR.w - 260 && fs > 12) { fs -= 0.5; font(ctx, `italic 400 ${fs}px ${SERIF}`); }
    ctx.fillText(s, FR.x + FR.w, yy);
  }
  font(ctx, `italic 400 18px ${SERIF}`); ctx.textAlign = 'left'; ctx.fillStyle = INK3;
  ctx.fillText('Author: Karen Lee', FR.x, H - 11);
}
