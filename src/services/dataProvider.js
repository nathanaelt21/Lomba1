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
import { hourly, isLiveParam, AIR_SOURCE, MARINE_SOURCE } from './openMeteo.js';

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
    if (!rows) return base;
    const nowMs = Date.now();
    // Last hour that is not in the future.
    let last = -1;
    for (let i = rows.t.length - 1; i >= 0; i--) if (rows.t[i] <= nowMs) { last = i; break; }
    if (last < 0) return base;

    const pick = (arr) => {
      for (let i = last; i >= Math.max(0, last - 48); i--) if (valid(arr?.[i])) return { v: arr[i], t: rows.t[i] };
      return null;
    };
    const values = { ...base.values };
    let anyLive = false;
    let tLive = 0;
    parametersFor(station.domain).forEach((p) => {
      if (!isLiveParam(station.domain, p.key)) return;
      const hit = p.key === 'ispu' ? pick(ispuHourly(rows)) : pick(rows[p.key]);
      if (!hit) return;
      values[p.key] = { value: hit.v, unit: p.unit, t: hit.t, live: true };
      anyLive = true;
      tLive = Math.max(tLive, hit.t);
    });
    if (!anyLive) return base;
    return {
      ...base,
      isDemo: false,
      source: sourceFor(station.domain),
      retrievedAt: nowMs,
      values,
      t: tLive,
    };
  },
};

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
