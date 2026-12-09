// WGS 84 / UTM zone 4N (EPSG:32604), Snyder's transverse Mercator series.
const A = 6378137, F = 1 / 298.257223563, K0 = 0.9996, LON0 = -159 * Math.PI / 180, FE = 500000;
const E2 = F * (2 - F), EP2 = E2 / (1 - E2);
const M1 = 1 - E2 / 4 - 3 * E2 ** 2 / 64 - 5 * E2 ** 3 / 256;
const M2 = 3 * E2 / 8 + 3 * E2 ** 2 / 32 + 45 * E2 ** 3 / 1024;
const M3 = 15 * E2 ** 2 / 256 + 45 * E2 ** 3 / 1024;
const M4 = 35 * E2 ** 3 / 3072;
const arc = p => A * (M1 * p - M2 * Math.sin(2 * p) + M3 * Math.sin(4 * p) - M4 * Math.sin(6 * p));

export function toUTM(lon, lat) {
  const p = lat * Math.PI / 180, l = lon * Math.PI / 180 - LON0;
  const s = Math.sin(p), c = Math.cos(p), t = Math.tan(p);
  const N = A / Math.sqrt(1 - E2 * s * s), T = t * t, C = EP2 * c * c, Q = c * l;
  const x = K0 * N * (Q + (1 - T + C) * Q ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * EP2) * Q ** 5 / 120);
  const y = K0 * (arc(p) + N * t * (Q * Q / 2 + (5 - T + 9 * C + 4 * C * C) * Q ** 4 / 24
    + (61 - 58 * T + T * T + 600 * C - 330 * EP2) * Q ** 6 / 720));
  return [x + FE, y];
}

export function fromUTM(e, n) {
  const e1 = (1 - Math.sqrt(1 - E2)) / (1 + Math.sqrt(1 - E2));
  const mu = n / K0 / (A * M1);
  const p1 = mu + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * Math.sin(2 * mu) + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * Math.sin(4 * mu)
    + (151 * e1 ** 3 / 96) * Math.sin(6 * mu);
  const s = Math.sin(p1), c = Math.cos(p1), t = Math.tan(p1);
  const N = A / Math.sqrt(1 - E2 * s * s), R = A * (1 - E2) / (1 - E2 * s * s) ** 1.5;
  const T = t * t, C = EP2 * c * c, D = (e - FE) / (N * K0);
  const lat = p1 - N * t / R * (D * D / 2 - (5 + 3 * T + 10 * C - 4 * C * C - 9 * EP2) * D ** 4 / 24
    + (61 + 90 * T + 298 * C + 45 * T * T - 252 * EP2 - 3 * C * C) * D ** 6 / 720);
  const lon = LON0 + (D - (1 + 2 * T + C) * D ** 3 / 6 + (5 - 2 * C + 28 * T - 3 * C * C + 8 * EP2 + 24 * T * T) * D ** 5 / 120) / c;
  return [lon * 180 / Math.PI, lat * 180 / Math.PI];
}

// grid convergence (deg): angle from grid north to true north, positive when true north lies west of grid north
export function convergence(lon, lat) {
  return (lon * Math.PI / 180 - LON0) * Math.sin(lat * Math.PI / 180) * 180 / Math.PI;
}
