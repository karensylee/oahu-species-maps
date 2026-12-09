// Live GBIF pull for any taxon in the Oʻahu window, reduced to the same model the curated species ship with.
const API = 'https://api.gbif.org/v1';
export const WINDOW = 'POLYGON((-158.32 21.22,-157.60 21.22,-157.60 21.74,-158.32 21.74,-158.32 21.22))';
const EBIRD = '4fa7b334-ce0d-4e88-aaae-2e0c138d049e', INAT = '50c9509d-22c7-4a22-a47d-8c48425ef4a7';
const CAP = 12000, PAGE = 300, PARALLEL = 3, MAX_UNCERT = 1000;

const PALETTES = {
  Aves: ['#C9773A', '#F4B26A', '#FFF1DC'], Plantae: ['#4E9A3A', '#A6E07A', '#F2FFE6'],
  Insecta: ['#B89A2E', '#F2DA6A', '#FFFBE0'], Mammalia: ['#7A5AC8', '#B9A2FF', '#F1ECFF'],
  Testudines: ['#2E8C8C', '#6FE3D6', '#E8FFFB'], Reptilia: ['#2E8C8C', '#6FE3D6', '#E8FFFB'],
  Squamata: ['#2E8C8C', '#6FE3D6', '#E8FFFB'], Actinopterygii: ['#2A6FB8', '#6FB8FF', '#E6F4FF'],
  Elasmobranchii: ['#2A6FB8', '#6FB8FF', '#E6F4FF'], Mollusca: ['#B8466A', '#F28FAB', '#FFEEF3'],
  Fungi: ['#C0602A', '#F5A066', '#FFF0E4'], Amphibia: ['#5E9E3E', '#B4E68A', '#F4FFE9'],
};
const IUCN = { EX: 'Extinct', EW: 'Extinct in the Wild', CR: 'Critically Endangered', EN: 'Endangered', VU: 'Vulnerable',
  NT: 'Near Threatened', LC: 'Least Concern', DD: 'Data Deficient' };

// GBIF answers bursts with 429 / 503: back off and retry
async function getJSON(url, signal, tries = 6) {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { signal });
    if (r.ok) return r.status === 204 ? null : r.json();
    if (i + 1 >= tries || ![429, 500, 502, 503, 504].includes(r.status)) throw new Error(`GBIF answered ${r.status} for ${new URL(url).pathname}`);
    const wait = (+r.headers.get('Retry-After') || 0) * 1000 || 1500 * 2 ** i;
    await new Promise(ok => setTimeout(ok, wait));
  }
}
const q = o => new URLSearchParams(o).toString();

export async function suggest(text, signal) {
  if (text.trim().length < 2) return [];
  const res = await getJSON(`${API}/species/suggest?${q({ q: text, limit: 12, datasetKey: 'd7dddbf4-2cf0-4f39-9b2a-bb099caae36c' })}`, signal);
  return res.filter(r => ['SPECIES', 'SUBSPECIES', 'VARIETY', 'GENUS'].includes(r.rank));
}

// CC0 or CC BY only (no NC, ND or SA)
function licenseOK(u) {
  u = String(u || '').toLowerCase();
  if (/by-nc|by-nd|by-sa|cc_by_nc|cc_by_nd|cc_by_sa|noncommercial/.test(u)) return false;
  return /publicdomain\/zero|cc0|licenses\/by\/\d|cc_by_\d/.test(u);
}
const licenseName = u => (/zero|cc0/i.test(u) ? 'CC0 1.0' : `CC BY ${(String(u).match(/by[/_](\d\.?\d?)/i) || [, '4.0'])[1].replace('_', '.')}`);

export async function liveModel(key, onProgress, signal) {
  onProgress('Looking up the taxon…');
  const sp = await getJSON(`${API}/species/${key}`, signal);
  const [vern, iucn] = await Promise.all([
    getJSON(`${API}/species/${key}/vernacularNames?limit=300`, signal).catch(() => ({ results: [] })),
    getJSON(`${API}/species/${key}/iucnRedListCategory`, signal).catch(() => null),
  ]);
  const names = vern?.results || [];
  const haw = names.find(v => v.language === 'haw')?.vernacularName;
  const engRaw = sp.vernacularName || names.find(v => v.language === 'eng')?.vernacularName;
  const eng = engRaw ? engRaw[0].toUpperCase() + engRaw.slice(1) : sp.canonicalName;
  const base = { taxonKey: key, geometry: WINDOW, hasCoordinate: true, hasGeospatialIssue: false, occurrenceStatus: 'PRESENT' };
  const head = await getJSON(`${API}/occurrence/search?${q({ ...base, limit: 0 })}`, signal);
  const total = head.count;
  if (!total) throw new Error(`GBIF has no Oʻahu records with coordinates for ${sp.canonicalName}.`);
  const want = Math.min(total, CAP), offsets = [];
  for (let o = 0; o < want; o += PAGE) offsets.push(o);
  const records = [];
  let done = 0;
  const worker = async () => {
    while (offsets.length) {
      const o = offsets.shift();
      const page = await getJSON(`${API}/occurrence/search?${q({ ...base, limit: PAGE, offset: o })}`, signal);
      records.push(...page.results);
      done += page.results.length;
      onProgress(`Fetching GBIF records… ${done.toLocaleString('en-US')} of ${want.toLocaleString('en-US')}`);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));

  const sites = new Map(), byYear = {}, sources = {};
  let blurred = 0, blurredINat = 0;
  const srcOf = r => (r.datasetKey === EBIRD ? 'eBird' : r.datasetKey === INAT ? 'iNaturalist' : 'other');
  const counts = { eBird: 0, iNaturalist: 0, other: 0 };
  for (const r of records) counts[srcOf(r)]++;
  const main = counts.eBird >= counts.iNaturalist ? (counts.eBird ? 'eBird' : counts.iNaturalist ? 'iNaturalist' : 'other') : 'iNaturalist';
  for (const r of records) {
    if (r.decimalLongitude == null) continue;
    if ((r.coordinateUncertaintyInMeters || 0) > MAX_UNCERT) { blurred++; if (r.datasetKey === INAT) blurredINat++; continue; }
    const src = srcOf(r);
    sources[src] = (sources[src] || 0) + 1;
    const k = `${r.decimalLongitude.toFixed(4)},${r.decimalLatitude.toFixed(4)}`;
    const s = sites.get(k) || { lon: 0, lat: 0, n: 0, r: 0 };
    s.lon += r.decimalLongitude; s.lat += r.decimalLatitude; s.n++; if (r.year >= 2000) s.r++;
    sites.set(k, s);
    if (r.year) { const y = byYear[r.year] || (byYear[r.year] = [0, 0]); y[src === main ? 0 : 1]++; }
  }
  if (!sites.size) throw new Error(`All ${total} Oʻahu records of ${sp.canonicalName} are blurred by more than 1 km (often to protect a rare species).`);

  // photo: first CC0 / CC BY still image (iNaturalist first: its image host allows canvas use)
  const photos = [];
  for (const r of records) for (const m of r.media || []) {
    if (m.type !== 'StillImage' || !m.identifier) continue;
    const lic = m.license || r.license;
    if (!licenseOK(lic)) continue;
    photos.push({ url: m.identifier.replace(/\/original\.(jpe?g|png)$/i, '/large.$1'), lic, who: m.creator || m.rightsHolder || r.recordedBy || 'unknown',
      inat: /inaturalist/.test(m.identifier), id: (m.identifier.match(/photos\/(\d+)/) || [])[1], year: r.year });
  }
  photos.sort((a, b) => b.inat - a.inat);

  const cls = sp.class || sp.kingdom, glow = PALETTES[sp.order] || PALETTES[sp.class] || PALETTES[sp.phylum] || PALETTES[sp.kingdom] || PALETTES.Aves;
  const siteArr = [...sites.values()].map(s => [+(s.lon / s.n).toFixed(5), +(s.lat / s.n).toFixed(5), s.n, s.r]).sort((a, b) => b[2] - a[2]);
  const today = new Date();
  const status = [sp.family ? `Family ${sp.family}` : null, iucn?.code && IUCN[iucn.code] ? `IUCN Red List: ${IUCN[iucn.code]} (via GBIF)` : null]
    .filter(Boolean).join(' · ') || `${cls || ''}`;
  const labels = { eBird: 'eBird checklists', iNaturalist: 'iNaturalist observations', other: 'surveys, museums and other datasets' };
  return {
    slug: `taxon-${key}`, taxonKey: key, scientific: sp.canonicalName, hawaiian: haw || eng, english: haw && eng !== sp.canonicalName ? eng : '',
    status, title: `${haw || eng} of Oʻahu`, subject: `the ${(haw || eng).toLowerCase() === sp.canonicalName.toLowerCase() ? sp.canonicalName : (haw || eng.toLowerCase())}`,
    protect: null, blurb: '', glow, glowGain: siteArr.length > 4000 ? 0.7 : siteArr.length > 1200 ? 1.0 : 1.5,
    photoCandidates: photos.slice(0, 6).map(p => ({ src: p.url, credit: `Photo: ${p.who}, ${p.inat ? `iNaturalist ${p.id}` : 'GBIF media'}${p.year ? ` (${p.year})` : ''}, ${licenseName(p.lic)}, via GBIF` })),
    hotspots: [], years: { label: labels[main], otherLabel: main === 'other' ? 'eBird and iNaturalist' : 'other datasets', data: byYear },
    total, blurred, blurredINat, sources, sites: siteArr, capped: total > CAP, fetchedCount: records.length,
    fetched: today.toISOString().slice(0, 10), partialYear: today.getFullYear(),
    query: `https://www.gbif.org/occurrence/search?taxon_key=${key}&geometry=${encodeURIComponent(WINDOW)}&has_coordinate=true&has_geospatial_issue=false&occurrence_status=present`,
  };
}
