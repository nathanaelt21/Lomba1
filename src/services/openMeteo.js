/**
 * Open-Meteo client (https://open-meteo.com) — gratis, tanpa API key, CORS aktif.
 *
 *  - Air Quality API : PM2.5, PM10, CO, NO2, SO2, O3 (model CAMS, µg/m³)
 *  - Marine API      : suhu permukaan laut (°C)
 *
 * Semua respons disimpan di cache memori per (jenis, rentang) supaya satu
 * halaman yang meminta banyak stasiun hanya memicu satu request.
 */
import { STATIONS } from '../data/stations.js';

const AQ_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality';
const MARINE_URL = 'https://marine-api.open-meteo.com/v1/marine';

/** SEAIR parameter key → Open-Meteo variable. */
export const AIR_VARS = {
  pm25: 'pm2_5',
  pm10: 'pm10',
  co: 'carbon_monoxide',
  no2: 'nitrogen_dioxide',
  so2: 'sulphur_dioxide',
  o3: 'ozone',
};
export const MARINE_VARS = { temp: 'sea_surface_temperature' };

export const AIR_SOURCE = { id: 'open-meteo-aq', name: 'Open-Meteo Air Quality API (model CAMS)', url: 'https://open-meteo.com/en/docs/air-quality-api' };
export const MARINE_SOURCE = { id: 'open-meteo-marine', name: 'Open-Meteo Marine API', url: 'https://open-meteo.com/en/docs/marine-weather-api' };

const cache = new Map();

const ymd = (ms) => new Date(ms).toISOString().slice(0, 10);

function buildUrl(base, vars, stations, span) {
  const p = new URLSearchParams({
    latitude: stations.map((s) => s.lat).join(','),
    longitude: stations.map((s) => s.lng).join(','),
    hourly: vars.join(','),
    timeformat: 'unixtime',
    timezone: 'GMT',
  });
  if (span === '1y') {
    const end = Date.now();
    p.set('start_date', ymd(end - 366 * 864e5));
    p.set('end_date', ymd(end));
  } else {
    p.set('past_days', '35');
    p.set('forecast_days', '1');
  }
  return `${base}?${p}`;
}

async function fetchJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
    const json = await res.json();
    if (json.error) throw new Error(json.reason || 'Open-Meteo error');
    return json;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Hourly data for every station of a domain, one request per domain+span.
 * Resolves to { [stationId]: { t: ms[], [seairKey]: number[] } }.
 */
function loadDomain(domain, span) {
  const key = `${domain}:${span}`;
  if (cache.has(key)) return cache.get(key);
  const stations = STATIONS.filter((s) => s.domain === domain);
  const map = domain === 'air' ? AIR_VARS : MARINE_VARS;
  const url = buildUrl(domain === 'air' ? AQ_URL : MARINE_URL, Object.values(map), stations, span);
  const job = fetchJson(url)
    .then((json) => {
      const list = Array.isArray(json) ? json : [json];
      const out = {};
      stations.forEach((s, i) => {
        const h = list[i]?.hourly;
        if (!h) return;
        const row = { t: h.time.map((x) => x * 1000) };
        Object.entries(map).forEach(([k, v]) => {
          row[k] = h[v] || [];
        });
        out[s.id] = row;
      });
      return out;
    })
    .catch((err) => {
      cache.delete(key); // allow a retry on the next request
      throw err;
    });
  cache.set(key, job);
  return job;
}

export const isLiveParam = (domain, key) =>
  domain === 'air' ? key === 'ispu' || key in AIR_VARS : key in MARINE_VARS;

/** Hourly rows for one station: { t: ms[], [key]: number[] } or null. */
export async function hourly(station, span = 'recent') {
  const all = await loadDomain(station.domain, span);
  return all[station.id] || null;
}
