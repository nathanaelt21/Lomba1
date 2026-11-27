/**
 * SEAIR data provider — the single entry point the UI uses for data.
 *
 * Every response follows one envelope:
 *
 *   {
 *     isDemo: boolean,        // true → nilai berasal dari estimasi model SEAIR
 *     source: { id, name },   // origin of the values
 *     retrievedAt: number,    // when SEAIR fetched/generated the data (ms)
 *     location: { id, name, area, lat, lng },
 *     parameter: { key, name, unit },
 *     period, resolution, range: { start, end },
 *     points: [{ t: ms, v: number }]
 *   }
 *
 * Mode default "live": parameter udara (PM2.5, PM10, CO, NO2, SO2, O3, ISPU
 * dihitung dari PM) dan suhu permukaan laut diambil dari Open-Meteo.
 * Parameter laut yang tidak tersedia di Open-Meteo (pH, DO, TSS, salinitas,
 * klorofil-a) memakai estimasi model SEAIR. Jika Open-Meteo gagal dihubungi,
 * semua nilai otomatis kembali ke estimasi.
 *
 * Set VITE_DATA_MODE=demo untuk memaksa memakai generator lokal saja.
 */
import { demoSeries, demoValueAt, PERIODS } from '../data/mock/demoGenerator.js';
import { getParameter, parametersFor } from '../data/parameters.js';
import { getStation, stationsFor, STATIONS } from '../data/stations.js';
import { illustrativeISPU } from '../utils/ispu.js';
import { now } from '../utils/clock.js';
import {
  hourly,
  airAt,
  weatherAt,
  geocode,
  clearCache,
  isLiveParam,
  AIR_SOURCE,
  MARINE_SOURCE,
} from './openMeteo.js';

const MODE = import.meta.env.VITE_DATA_MODE || 'live';

const HOUR = 3600e3;
const DAY = 24 * HOUR;

const ESTIMATE_SOURCE = { id: 'estimate', name: 'Estimasi model SEAIR (parameter ini belum tersedia di Open-Meteo)' };

const locationOf = (s) => ({ id: s.id, name: s.name, area: s.area, lat: s.lat, lng: s.lng });
const paramOf = (p) => ({ key: p.key, name: p.name, unit: p.unit, decimals: p.decimals });
const sourceFor = (domain) => (domain === 'air' ? AIR_SOURCE : MARINE_SOURCE);
const valid = (v) => v !== null && v !== undefined && Number.isFinite(v);

// ---------------------------------------------------------------------------
// Estimate adapter (local generator)
// ---------------------------------------------------------------------------
const estimate = {
  series({ station, param, period, end }) {
    const { points, start, end: e, resolution } = demoSeries(station.id, param.key, period, end);
    return {
      isDemo: true,
      source: ESTIMATE_SOURCE,
      retrievedAt: now(),
      location: locationOf(station),
      parameter: paramOf(param),
      period,
      resolution,
      range: { start, end: e },
      points,
    };
  },
  latest(station, at = now()) {
    const t = Math.floor(at / HOUR) * HOUR;
    const values = {};
    parametersFor(station.domain).forEach((p) => {
      values[p.key] = { value: demoValueAt(station.id, p.key, t, true), unit: p.unit, t, live: false };
    });
    return { isDemo: true, source: ESTIMATE_SOURCE, retrievedAt: now(), location: locationOf(station), station, values, t };
  },
};

// ---------------------------------------------------------------------------
// Open-Meteo helpers
// ---------------------------------------------------------------------------

/** Average hourly values into the same buckets the charts expect. */
function bucketize(times, values, period, end) {
  const cfg = PERIODS[period] || PERIODS['30d'];
  const endT = period === '7d' ? Math.floor(end / cfg.step) * cfg.step : Math.floor(end / DAY) * DAY;
  const startT = endT - cfg.days * DAY;
  const n = Math.round((endT - startT) / cfg.step);
  const sum = new Float64Array(n);
  const cnt = new Uint32Array(n);
  for (let i = 0; i < times.length; i++) {
    const t = times[i];
    const v = values[i];
    if (t <= startT || t > endT || !valid(v)) continue;
    const k = Math.ceil((t - startT) / cfg.step) - 1;
    sum[k] += v;
    cnt[k] += 1;
  }
  const points = [];
  for (let k = 0; k < n; k++) if (cnt[k]) points.push({ t: startT + (k + 1) * cfg.step, v: sum[k] / cnt[k] });
  return { points, start: startT, end: endT, resolution: cfg.resolution };
}

/** Hourly ISPU series from PM2.5 & PM10 (24-hour rolling mean, like the official index). */
function ispuHourly(rows) {
  const out = new Array(rows.t.length).fill(null);
  for (let i = 0; i < rows.t.length; i++) {
    let s25 = 0, n25 = 0, s10 = 0, n10 = 0;
    for (let j = Math.max(0, i - 23); j <= i; j++) {
      if (valid(rows.pm25[j])) (s25 += rows.pm25[j]), n25++;
      if (valid(rows.pm10[j])) (s10 += rows.pm10[j]), n10++;
    }
    if (n25 && n10) out[i] = illustrativeISPU(s25 / n25, s10 / n10);
  }
  return out;
}

const live = {
  async series({ station, param, period, end }) {
    const span = period === '1y' || end < Date.now() - 28 * DAY ? '1y' : 'recent';
    const rows = await hourly(station, span);
    if (!rows) throw new Error('Tidak ada data Open-Meteo untuk lokasi ini');
    const values = param.key === 'ispu' ? ispuHourly(rows) : rows[param.key];
    const { points, start, end: e, resolution } = bucketize(rows.t, values || [], period, end);
    if (!points.length) throw new Error('Data Open-Meteo kosong untuk rentang ini');
    return {
      isDemo: false,
      source: sourceFor(station.domain),
      retrievedAt: Date.now(),
      location: locationOf(station),
      parameter: paramOf(param),
      period,
      resolution,
      range: { start, end: e },
      points,
    };
  },

  async latest(station) {
    const base = estimate.latest(station);
    let rows;
    try {
      rows = await hourly(station, 'recent');
    } catch {
      return base;
    }
    return mergeLive(base, rows, station.domain);
  },
};

/** Index of the last hour that is not in the future, or -1. */
function lastPastIndex(rows) {
  const nowMs = Date.now();
  for (let i = rows.t.length - 1; i >= 0; i--) if (rows.t[i] <= nowMs) return i;
  return -1;
}

/** Overlay the newest live Open-Meteo values onto an estimate envelope. */
function mergeLive(base, rows, domain) {
  if (!rows) return base;
  const last = lastPastIndex(rows);
  if (last < 0) return base;
  const pick = (arr) => {
    for (let i = last; i >= Math.max(0, last - 48); i--) if (valid(arr?.[i])) return { v: arr[i], t: rows.t[i] };
    return null;
  };
  const values = { ...base.values };
  let anyLive = false;
  let tLive = 0;
  parametersFor(domain).forEach((p) => {
    if (!isLiveParam(domain, p.key)) return;
    const hit = p.key === 'ispu' ? pick(ispuHourly(rows)) : pick(rows[p.key]);
    if (!hit) return;
    values[p.key] = { value: hit.v, unit: p.unit, t: hit.t, live: true };
    anyLive = true;
    tLive = Math.max(tLive, hit.t);
  });
  if (!anyLive) return base;
  return { ...base, isDemo: false, source: sourceFor(domain), retrievedAt: Date.now(), values, t: tLive };
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
async function series({ stationId, parameter, period = '30d', end = now() }) {
  const station = getStation(stationId);
  const param = getParameter(parameter);
  if (!station || !param) throw new Error(`Unknown station/parameter: ${stationId}/${parameter}`);
  const opts = { station, param, period, end };
  if (MODE === 'demo' || !isLiveParam(station.domain, param.key)) return estimate.series(opts);
  try {
    return await live.series(opts);
  } catch (err) {
    console.warn('[SEAIR] Open-Meteo tidak tersedia, memakai estimasi:', err.message);
    return estimate.series(opts);
  }
}

async function latest(stationId, at) {
  const station = getStation(stationId);
  if (!station) throw new Error(`Unknown station: ${stationId}`);
  if (MODE === 'demo') return estimate.latest(station, at);
  return live.latest(station);
}

export const dataMode = MODE;
export const periods = PERIODS;

export const getSeries = (opts) => series(opts);
export const getLatest = (stationId, at) => latest(stationId, at);
export const getLatestAll = (domain, at) =>
  Promise.all((domain ? stationsFor(domain) : STATIONS).map((s) => latest(s.id, at)));
export const getStations = async (domain) => (domain ? stationsFor(domain) : STATIONS);

// ---------------------------------------------------------------------------
// Free points (search results, "my location", map clicks)
// ---------------------------------------------------------------------------

/** A station-like object for any coordinate, so the map can treat it the same way. */
export const makePlace = ({ lat, lng, name, area }) => ({
  id: `pt:${lat.toFixed(4)},${lng.toFixed(4)}`,
  domain: 'air',
  place: true,
  name: name || 'Titik pilihan',
  area: area || `${lat.toFixed(3)}, ${lng.toFixed(3)}`,
  lat,
  lng,
  kind: 'Lokasi pilihan',
  reference: 'Model kualitas udara Open-Meteo pada titik ini',
});

/** Latest air values for any point. Throws if Open-Meteo is unreachable (no estimate exists for free points). */
export async function getPlaceLatest(place) {
  const rows = await airAt(place.lat, place.lng);
  const base = { isDemo: false, source: AIR_SOURCE, retrievedAt: Date.now(), location: locationOf(place), station: place, values: {}, t: 0 };
  const merged = mergeLive(base, rows, 'air');
  if (!merged.t) throw new Error('Open-Meteo tidak punya data untuk titik ini');
  // Fill any missing pollutant with null so the UI can show "—".
  parametersFor('air').forEach((p) => {
    if (!merged.values[p.key]) merged.values[p.key] = { value: null, unit: p.unit, t: merged.t, live: false };
  });
  return merged;
}

/**
 * Hourly trend of the last `hours` for a station or free point.
 * Returns [{ t, v }] (live) or an estimate series when the parameter has no live source.
 */
export async function getTrend(target, key, hours = 24) {
  const domain = target.domain;
  if (MODE !== 'demo' && isLiveParam(domain, key)) {
    try {
      const rows = target.place ? await airAt(target.lat, target.lng) : await hourly(target, 'recent');
      if (rows) {
        const values = key === 'ispu' ? ispuHourly(rows) : rows[key] || [];
        const last = lastPastIndex(rows);
        const pts = [];
        for (let i = Math.max(0, last - hours + 1); i <= last; i++) if (valid(values[i])) pts.push({ t: rows.t[i], v: values[i] });
        if (pts.length > 1) return { live: true, points: pts };
      }
    } catch {
      /* fall through to estimate */
    }
  }
  if (target.place) return { live: false, points: [] };
  const end = now();
  const pts = [];
  for (let k = hours - 1; k >= 0; k--) {
    const t = Math.floor(end / HOUR) * HOUR - k * HOUR;
    pts.push({ t, v: demoValueAt(target.id, key, t, true) });
  }
  return { live: false, points: pts };
}

/** Current weather for a list of stations/points (same order). */
export const getWeather = (points) => weatherAt(points.map((p) => ({ lat: p.lat, lng: p.lng })));

/** Forget cached Open-Meteo responses so the next request fetches fresh data. */
export const refreshData = () => clearCache();

export { geocode };
