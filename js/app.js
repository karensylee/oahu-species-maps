import { render } from './render.js';
import { suggest, liveModel } from './gbif.js';

const $ = id => document.getElementById(id);
const canvas = $('map'), status = $('status'), select = $('species'), searchBox = $('search'), results = $('results');
const LIVE = '__live__';
let assets = null, current = null, busy = 0, abort = null;

const setStatus = (s, err = false) => { status.textContent = s; status.classList.toggle('error', err); };
const loadImage = (src, cors = false) => new Promise((ok, no) => {
  const im = new Image(); if (cors) im.crossOrigin = 'anonymous';
  im.onload = () => ok(im); im.onerror = () => no(new Error(`could not load ${src}`)); im.src = src;
});
const dateLabel = iso => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

async function loadGrid(meta) {
  const blob = await (await fetch('data/grid.png')).blob();
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(bmp.width, bmp.height), ctx = c.getContext('2d');
  ctx.drawImage(bmp, 0, 0);
  const d = ctx.getImageData(0, 0, bmp.width, bmp.height).data, n = bmp.width * bmp.height;
  const z = new Float32Array(n), cls = new Uint8Array(n);
  for (let i = 0; i < n; i++) { z[i] = ((d[i * 4] << 8) | d[i * 4 + 1]) - 6000; cls[i] = d[i * 4 + 2]; }
  return { z, cls, cols: meta.cols, rows: meta.rows, cell: meta.cell_m };
}

async function init() {
  setStatus('Loading relief and fonts…');
  const index = await (await fetch('data/index.json')).json();
  const faces = ['300 40px "Noto Sans"', '400 20px "Noto Sans"', '500 20px "Noto Sans"', '600 20px "Noto Sans"',
    '400 20px "EB Garamond"', '500 20px "EB Garamond"', 'italic 400 20px "EB Garamond"'];
  const [base, grid] = await Promise.all([loadImage('data/base.jpg'), loadGrid(index.grid),
    ...faces.map(f => document.fonts.load(f, 'ʻŌāēīū Aa'))]);
  assets = { base, grid, index };
  for (const s of index.species) select.add(new Option(`${s.label}  (${s.scientific})`, s.slug));
  select.add(new Option('Another species: search GBIF live…', LIVE));
  const want = decodeURIComponent(location.hash.slice(1));
  if (want.startsWith('taxon=')) { select.value = LIVE; showSearch(true); await drawLive(+want.slice(6)); }
  else { select.value = index.species.some(s => s.slug === want) ? want : index.species[0].slug; await drawCurated(select.value); }
}

async function draw(model, photo) {
  const my = ++busy;
  model.photo = photo ? model.photo : null;
  model.fetchedLabel = dateLabel(model.fetched);
  if (!model.partialYear) model.partialYear = +model.fetched.slice(0, 4);
  const off = document.createElement('canvas');
  const st = await render(off, model, { ...assets, photo }, s => my === busy && setStatus(s));
  if (my !== busy) return;
  current = model;
  canvas.width = off.width; canvas.height = off.height;
  canvas.getContext('2d').drawImage(off, 0, 0);
  $('download').disabled = false;
  $('gbif-link').href = model.query;
  setStatus(`${model.hawaiian}: ${st.mapped.toLocaleString('en-US')} records at ${st.sites.toLocaleString('en-US')} sites mapped` +
    (model.blurred ? ` · ${model.blurred.toLocaleString('en-US')} left off (location blurred > 1 km)` : '') +
    (model.capped ? ` · live fetch stopped at ${model.fetchedCount.toLocaleString('en-US')} of ${model.total.toLocaleString('en-US')}` : ''));
}

async function drawCurated(slug) {
  showSearch(false);
  history.replaceState(null, '', `#${slug}`);
  setStatus('Loading records…');
  const model = await (await fetch(`data/species/${slug}.json`)).json();
  const photo = await loadImage(model.photo.src).catch(() => null);
  await draw(model, photo);
}

async function drawLive(key) {
  if (abort) abort.abort();
  abort = new AbortController();
  history.replaceState(null, '', `#taxon=${key}`);
  try {
    const model = await liveModel(key, s => setStatus(s), abort.signal);
    let photo = null;
    for (const c of model.photoCandidates) {
      photo = await loadImage(c.src, true).catch(() => null);
      if (photo) { model.photo = c; break; }
    }
    await draw(model, photo);
  } catch (e) {
    if (e.name !== 'AbortError') setStatus(e.message, true);
  }
}

function showSearch(on) {
  $('search-wrap').hidden = !on;
  if (on) searchBox.focus();
}

select.addEventListener('change', () => {
  if (select.value === LIVE) { showSearch(true); setStatus('Type a Hawaiian, English or scientific name, then pick a taxon.'); }
  else drawCurated(select.value).catch(e => setStatus(e.message, true));
});

let sugAbort = null, sugTimer = 0;
searchBox.addEventListener('input', () => {
  clearTimeout(sugTimer);
  sugTimer = setTimeout(async () => {
    if (sugAbort) sugAbort.abort();
    sugAbort = new AbortController();
    try {
      const list = await suggest(searchBox.value, sugAbort.signal);
      results.replaceChildren(...list.map(r => {
        const li = document.createElement('li'); li.tabIndex = 0;
        li.innerHTML = `<i></i> <span></span>`;
        li.querySelector('i').textContent = r.canonicalName || r.scientificName;
        li.querySelector('span').textContent = [r.rank.toLowerCase(), r.family, r.class].filter(Boolean).join(' · ');
        const go = () => { results.replaceChildren(); searchBox.value = r.canonicalName; drawLive(r.key); };
        li.addEventListener('click', go); li.addEventListener('keydown', e => e.key === 'Enter' && go());
        return li;
      }));
    } catch (e) { if (e.name !== 'AbortError') setStatus(e.message, true); }
  }, 250);
});

$('download').addEventListener('click', () => {
  canvas.toBlob(b => {
    const a = document.createElement('a');
    const stem = (current.slug || 'species').replace(/[^a-z0-9-]/gi, '');
    a.href = URL.createObjectURL(b); a.download = `Oahu_${stem}_Firefly_style_3000px.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/png');
});

init().catch(e => setStatus(e.message, true));
