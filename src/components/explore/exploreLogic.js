/**
 * Pure helpers for the explore map: weather wording, wind, distance,
 * the adaptive insight text and the "better places nearby" ranking.
 */
import { ispuCategory } from '../../utils/ispu.js';
import { getParameter, assessValue } from '../../data/parameters.js';
import { stationStatus } from '../../utils/status.js';
import { formatValue } from '../../utils/format.js';

// ---------- Weather ---------------------------------------------------------
export function weatherText(code) {
  if (code == null) return { text: '—', icon: 'sun' };
  if (code === 0) return { text: 'Cerah', icon: 'sun' };
  if (code === 1) return { text: 'Cerah berawan', icon: 'sun' };
  if (code === 2) return { text: 'Berawan', icon: 'cloud' };
  if (code === 3) return { text: 'Mendung', icon: 'cloud' };
  if (code === 45 || code === 48) return { text: 'Berkabut', icon: 'cloud' };
  if (code >= 51 && code <= 57) return { text: 'Gerimis', icon: 'rain' };
  if (code >= 61 && code <= 67) return { text: 'Hujan', icon: 'rain' };
  if (code >= 80 && code <= 82) return { text: 'Hujan lokal', icon: 'rain' };
  if (code >= 95) return { text: 'Badai petir', icon: 'rain' };
  return { text: 'Berawan', icon: 'cloud' };
}

const COMPASS = ['Utara', 'Timur Laut', 'Timur', 'Tenggara', 'Selatan', 'Barat Daya', 'Barat', 'Barat Laut'];
export const compass = (deg) => (deg == null ? '' : COMPASS[Math.round(((deg % 360) + 360) % 360 / 45) % 8]);

/** Jakarta's coast faces north: wind from roughly NW–NE comes off the sea. */
const fromSea = (deg) => deg != null && (deg >= 290 || deg <= 70);

// ---------- Geometry --------------------------------------------------------
export function distanceKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export const formatKm = (d) => `${formatValue(d, d < 10 ? 1 : 0)} km`;

// ---------- Status ----------------------------------------------------------
export function exposureLabel(ispu) {
  if (ispu == null) return 'Belum ada data';
  if (ispu <= 50) return 'Paparan polusi rendah';
  if (ispu <= 100) return 'Paparan polusi sedang';
  return 'Paparan polusi tinggi';
}

// ---------- Adaptive insight ------------------------------------------------
export function buildInsight(latest, wx) {
  if (!latest) return null;
  const { station, values } = latest;
  const parts = [];
  if (station.domain === 'air') {
    const ispu = values.ispu?.value;
    if (ispu != null) parts.push(ispuCategory(ispu).advice);
  } else {
    const st = stationStatus(latest);
    const sst = values.temp?.value;
    if (sst != null) {
      parts.push(
        sst >= 30
          ? `Suhu permukaan laut ${formatValue(sst, 1)} °C cukup tinggi. Air yang hangat menyimpan lebih sedikit oksigen dan bisa membuat karang stres.`
          : `Suhu permukaan laut ${formatValue(sst, 1)} °C masih dalam kisaran yang nyaman bagi biota laut.`
      );
    }
    parts.push(`${st.label}. Nilai selain suhu laut adalah estimasi model SEAIR.`);
  }
  if (wx && wx.wind != null) {
    const dir = compass(wx.windDir);
    if (wx.wind < 6) parts.push(`Angin lemah (${formatValue(wx.wind, 0)} km/jam), jadi polutan cenderung bertahan di sekitar lokasi.`);
    else if (fromSea(wx.windDir))
      parts.push(`Angin ${formatValue(wx.wind, 0)} km/jam bertiup dari arah laut (${dir}), membantu mengencerkan polutan di pesisir.`);
    else
      parts.push(
        `Angin ${formatValue(wx.wind, 0)} km/jam bertiup dari arah darat (${dir}), sehingga polutan kota bisa terbawa ke atas Teluk Jakarta.`
      );
  }
  if (wx && wx.code >= 51) parts.push('Hujan membantu "mencuci" partikel dari udara, tetapi juga membawa limpasan kota ke laut.');
  return parts.join(' ');
}

// ---------- Recommendations -------------------------------------------------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const STATUS_SCORE = { good: 92, watch: 68, poor: 42, none: 55 };

/**
 * Rank other locations of the same domain by condition and distance.
 * Returns [{ latest, score, dist, reason, label }].
 */
export function recommend(selected, list, limit = 3) {
  if (!selected || !list?.length) return [];
  const domain = selected.station.domain;
  const here = selected.station;
  const hereIspu = selected.values.ispu?.value;
  return list
    .filter((l) => l.station.domain === domain && l.station.id !== here.id)
    .map((l) => {
      const dist = distanceKm(here, l.station);
      let score;
      let reason;
      let label;
      if (domain === 'air') {
        const ispu = l.values.ispu?.value ?? 150;
        score = clamp(Math.round(100 - ispu * 0.35 - Math.min(dist, 40) * 0.6), 0, 100);
        label = exposureLabel(ispu);
        const diff = hereIspu ? Math.round(((hereIspu - ispu) / hereIspu) * 100) : 0;
        reason =
          `ISPU ${Math.round(ispu)} (${ispuCategory(ispu).id}). ` +
          (diff > 2 ? `Sekitar ${diff}% lebih rendah dari lokasi ini. ` : diff < -2 ? `Sedikit lebih tinggi dari lokasi ini, tetapi dekat. ` : 'Mirip dengan lokasi ini. ') +
          `Jaraknya ${formatKm(dist)}. ${l.station.kind ? `Jenis lokasi: ${l.station.kind.toLowerCase()}.` : ''}`;
      } else {
        const st = stationStatus(l);
        score = clamp(Math.round(STATUS_SCORE[st.status] - Math.min(dist, 60) * 0.3), 0, 100);
        label = st.label;
        const doP = getParameter('do');
        const doV = l.values.do?.value;
        reason =
          `${st.label}. ` +
          (doV != null ? `Oksigen terlarut sekitar ${formatValue(doV, 1)} mg/L (${assessValue(doP, doV) === 'good' ? 'cukup untuk biota' : 'perlu dipantau'}, estimasi). ` : '') +
          `Jaraknya ${formatKm(dist)} dari titik ini.`;
      }
      return { latest: l, score, dist, reason, label };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
