import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MapContainer, TileLayer, Marker, Tooltip, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import Logo from '../brand/Logo.jsx';
import Icon from '../ui/Icon.jsx';
import {
  getLatestAll,
  getPlaceLatest,
  getTrend,
  getWeather,
  refreshData,
  makePlace,
  geocode,
} from '../../services/dataProvider.js';
import { useAsync } from '../../hooks/useAsync.js';
import { STATIONS, MAP_VIEWS, getStation } from '../../data/stations.js';
import { getParameter, assessValue, parametersFor, STATUS_LABEL } from '../../data/parameters.js';
import { ispuCategory } from '../../utils/ispu.js';
import { stationStatus, STATUS_HEX } from '../../utils/status.js';
import { formatValue, formatDateTime } from '../../utils/format.js';
import { weatherText, compass, buildInsight, recommend, formatKm, exposureLabel, distanceKm } from './exploreLogic.js';
import './ExploreMap.css';

const FAV_KEY = 'seair:favorites';

// ---------------------------------------------------------------------------
// Small inline glyphs that the shared icon set does not have
// ---------------------------------------------------------------------------
const GLYPHS = {
  star: <path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />,
  compare: (
    <>
      <path d="M7 4v16M17 4v16" />
      <path d="M3 8h8M13 16h8" />
    </>
  ),
  share: (
    <>
      <circle cx="18" cy="5" r="2.6" />
      <circle cx="6" cy="12" r="2.6" />
      <circle cx="18" cy="19" r="2.6" />
      <path d="m8.3 10.8 7.4-4.3M8.3 13.2l7.4 4.3" />
    </>
  ),
  refresh: (
    <>
      <path d="M20 11a8 8 0 0 0-14.6-4.5L4 8" />
      <path d="M4 3v5h5" />
      <path d="M4 13a8 8 0 0 0 14.6 4.5L20 16" />
      <path d="M20 21v-5h-5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  locate: (
    <>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2.4" />
      <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
    </>
  ),
  chevron: <path d="m6 9 6 6 6-6" />,
  cloud: <path d="M7 18h10a4 4 0 0 0 .6-8 6 6 0 0 0-11.4 1.6A3.3 3.3 0 0 0 7 18z" />,
  bay: (
    <>
      <path d="M3 17c2-1.6 4-1.6 6 0s4 1.6 6 0 4-1.6 6 0" />
      <path d="M5 11a7 7 0 0 1 14 0" />
    </>
  ),
  back: <path d="M15 5 8 12l7 7" />,
};
function Glyph({ name, size = 18 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {GLYPHS[name]}
    </svg>
  );
}
const WxIcon = ({ icon, size = 16 }) => (icon === 'cloud' ? <Glyph name="cloud" size={size} /> : <Icon name={icon} size={size} />);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function readFavs() {
  try {
    return JSON.parse(localStorage.getItem(FAV_KEY) || '[]');
  } catch {
    return [];
  }
}
function writeFavs(list) {
  try {
    localStorage.setItem(FAV_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable: favourites only last for this visit */
  }
}

/** Resolve the initial target from the URL (?loc=dki1 or ?lat=&lng=&name=). */
function targetFromParams(params) {
  const loc = params.get('loc');
  if (loc && getStation(loc)) return getStation(loc);
  const lat = parseFloat(params.get('lat'));
  const lng = parseFloat(params.get('lng'));
  if (Number.isFinite(lat) && Number.isFinite(lng)) return makePlace({ lat, lng, name: params.get('name') || undefined });
  return null;
}

function markerIcon(target, color, selected) {
  const glyph = target.place
    ? '<circle cx="12" cy="10" r="3.2" /><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />'
    : target.domain === 'air'
      ? '<path d="M3 9h11a3 3 0 1 0-3-3M3 14h15a3 3 0 1 1-3 3" />'
      : '<path d="M2 10c2.5-2.5 5-2.5 7.5 0s5 2.5 7.5 0 3.5-2 5-1M2 16c2.5-2.5 5-2.5 7.5 0s5 2.5 7.5 0 3.5-2 5-1" />';
  return L.divIcon({
    className: '',
    iconSize: [40, 48],
    iconAnchor: [20, 46],
    html: `<span class="xmk xmk--${target.place ? 'place' : target.domain} ${selected ? 'is-selected' : ''}" style="--mk:${color}">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">${glyph}</svg>
    </span>`,
  });
}

// ---------------------------------------------------------------------------
// Map plumbing (must live inside <MapContainer>)
// ---------------------------------------------------------------------------
function MapBridge({ mapRef, target, onPick }) {
  const map = useMap();
  useEffect(() => {
    mapRef.current = map;
  }, [map, mapRef]);
  useEffect(() => {
    if (target) map.flyTo([target.lat, target.lng], Math.max(map.getZoom(), target.place ? 12 : 11), { duration: 0.8 });
  }, [target, map]);
  useMapEvents({
    click: (e) => onPick(e.latlng),
  });
  return null;
}

// ---------------------------------------------------------------------------
// Sparkline
// ---------------------------------------------------------------------------
function Sparkline({ points, color, unit, decimals = 0 }) {
  if (!points || points.length < 2) return <p className="xmap__muted">Tren belum tersedia.</p>;
  const w = 300;
  const h = 64;
  const vs = points.map((p) => p.v);
  const min = Math.min(...vs);
  const max = Math.max(...vs);
  const span = max - min || 1;
  const x = (i) => (i / (points.length - 1)) * w;
  const y = (v) => h - 6 - ((v - min) / span) * (h - 14);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const area = `${line}L${w},${h}L0,${h}Z`;
  const last = points[points.length - 1];
  return (
    <div className="xspark">
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
        <path d={area} fill={color} opacity=".14" />
        <path d={line} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        <circle cx={x(points.length - 1)} cy={y(last.v)} r="4" fill={color} />
      </svg>
      <div className="xspark__axis">
        <span>{formatDateTime(points[0].t).replace(' WIB', '')}</span>
        <span>
          min {formatValue(min, decimals)} · maks {formatValue(max, decimals)} {unit}
        </span>
        <span>sekarang</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Detail panel
// ---------------------------------------------------------------------------
function StatTile({ label, value, unit, note, status = 'none', est }) {
  return (
    <div className={`xtile xtile--${status}`} style={{ '--tone': STATUS_HEX[status] }}>
      <span className="xtile__label">
        {label}
        {est && <em title="Estimasi model SEAIR, belum tersedia di Open-Meteo">est.</em>}
      </span>
      <b className="xtile__value">
        {value}
        {unit && <small>{unit}</small>}
      </b>
      {note && <span className="xtile__note">{note}</span>}
    </div>
  );
}

function DetailPanel({ latest, wx, trend, loading, error, isFav, onFav, onShare, compare, onClose }) {
  const [showAll, setShowAll] = useState(false);
  if (error) {
    return (
      <div className="xdetail">
        <p className="xmap__muted">Data untuk lokasi ini belum bisa diambil dari Open-Meteo. Coba lagi beberapa saat lagi.</p>
      </div>
    );
  }
  if (!latest || loading) {
    return (
      <div className="xdetail xdetail--loading" aria-busy="true">
        <span />
        <span />
        <span />
      </div>
    );
  }
  const { station, values, t } = latest;
  const isAir = station.domain === 'air';
  const st = stationStatus(latest);
  const w = weatherText(wx?.code);
  const insight = buildInsight(latest, wx);
  const pm25P = getParameter('pm25');
  const tempP = getParameter('temp');
  const doP = getParameter('do');
  const phP = getParameter('ph');
  const ispu = values.ispu?.value;

  return (
    <div className="xdetail">
      <div className="xdetail__head">
        <span className={`xdetail__kind xdetail__kind--${station.place ? 'place' : station.domain}`}>
          {station.place ? 'Lokasi pilihan' : isAir ? 'Stasiun udara' : 'Titik laut'}
        </span>
        {onClose && (
          <button className="xicon-btn xicon-btn--ghost" onClick={onClose} aria-label="Kembali ke lokasi awal">
            <Icon name="close" size={16} />
          </button>
        )}
      </div>
      <h2 className="xdetail__name">{station.short || station.name}</h2>
      <p className="xdetail__area">{station.area}</p>

      <div className="xdetail__chips">
        <span className="xchip xchip--status" style={{ '--tone': st.color }}>
          <i />
          {isAir ? ispuCategory(ispu ?? 0).id : STATUS_LABEL[st.status] || 'Belum dinilai'}
        </span>
        {isAir && <span className="xchip">{exposureLabel(ispu)}</span>}
        <span className="xchip xchip--live">
          <i /> {latest.isDemo ? 'Estimasi' : 'Data terbaru'}
        </span>
      </div>

      {isAir ? (
        <div className="xtiles">
          <StatTile label="ISPU" value={ispu != null ? Math.round(ispu) : '—'} note={ispu != null ? ispuCategory(ispu).id : ''} status={assessValue(getParameter('ispu'), ispu)} />
          <StatTile
            label="PM2.5"
            value={formatValue(values.pm25?.value, 0)}
            unit="µg/m³"
            note={values.pm25?.value != null ? STATUS_LABEL[assessValue(pm25P, values.pm25.value)] : ''}
            status={assessValue(pm25P, values.pm25?.value)}
          />
          <StatTile label="Suhu udara" value={wx?.temp != null ? `${formatValue(wx.temp, 0)}°` : '—'} note={w.text} />
        </div>
      ) : (
        <div className="xtiles">
          <StatTile label="Suhu laut" value={formatValue(values.temp?.value, 1)} unit="°C" note="Open-Meteo Marine" status={assessValue(tempP, values.temp?.value)} est={!values.temp?.live} />
          <StatTile label="Oksigen" value={formatValue(values.do?.value, 1)} unit="mg/L" note={STATUS_LABEL[assessValue(doP, values.do?.value)]} status={assessValue(doP, values.do?.value)} est />
          <StatTile label="pH" value={formatValue(values.ph?.value, 2)} note={STATUS_LABEL[assessValue(phP, values.ph?.value)]} status={assessValue(phP, values.ph?.value)} est />
        </div>
      )}

      {wx && (
        <div className="xdetail__wx">
          <span>
            <Icon name="drop" size={15} /> {formatValue(wx.humidity, 0)}% lembap
          </span>
          <span>
            <Icon name="wind" size={15} /> {formatValue(wx.wind, 0)} km/jam {compass(wx.windDir)}
          </span>
          <span>
            <WxIcon icon={w.icon} size={15} /> {isAir ? w.text : `Udara ${formatValue(wx.temp, 0)}°, ${w.text.toLowerCase()}`}
          </span>
        </div>
      )}

      <button className="xdetail__more" onClick={() => setShowAll((s) => !s)} aria-expanded={showAll}>
        {showAll ? 'Sembunyikan' : isAir ? 'Lihat semua polutan' : 'Lihat semua parameter laut'}
        <span className={showAll ? 'is-open' : ''}>
          <Glyph name="chevron" size={16} />
        </span>
      </button>
      {showAll && (
        <ul className="xdetail__params">
          {parametersFor(station.domain).map((p) => {
            const v = values[p.key]?.value;
            const s = assessValue(p, v);
            return (
              <li key={p.key}>
                <span>
                  {p.short || p.name}
                  {!values[p.key]?.live && <em>est.</em>}
                </span>
                <b>
                  {formatValue(v, p.decimals)} <small>{p.unit === 'indeks' ? '' : p.unit}</small>
                </b>
                <i style={{ background: STATUS_HEX[s] }} title={STATUS_LABEL[s]} />
              </li>
            );
          })}
        </ul>
      )}

      <div className="xdetail__section">
        <h3>
          Tren 24 jam · {isAir ? 'ISPU' : 'suhu laut'}
          {trend && !trend.live && <em> (estimasi)</em>}
        </h3>
        <Sparkline points={trend?.points} color={isAir ? '#2b8fb8' : '#18a6a6'} unit={isAir ? '' : '°C'} decimals={isAir ? 0 : 1} />
      </div>

      {insight && (
        <div className="xinsight">
          <h3>
            <Icon name="leaf" size={16} /> Insight adaptif
          </h3>
          <p>{insight}</p>
        </div>
      )}

      {compare}

      <p className="xdetail__source">
        {isAir ? 'Model kualitas udara · Open-Meteo (CAMS)' : 'Suhu laut · Open-Meteo Marine; lainnya estimasi model'}
        <br />
        Diperbarui: {t ? formatDateTime(t) : '—'}
      </p>

      <div className="xdetail__actions">
        <button className={isFav ? 'is-on' : ''} onClick={onFav} aria-pressed={isFav}>
          <Glyph name="star" size={16} /> {isFav ? 'Tersimpan' : 'Simpan favorit'}
        </button>
        <button onClick={onShare}>
          <Glyph name="share" size={16} /> Bagikan
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Compare box
// ---------------------------------------------------------------------------
function CompareBox({ latest, list, otherId, setOtherId, wxById }) {
  if (!latest) return null;
  const domain = latest.station.domain;
  const options = list.filter((l) => l.station.domain === domain && l.station.id !== latest.station.id);
  const other = options.find((l) => l.station.id === otherId) || null;
  const rows =
    domain === 'air'
      ? [
          ['ISPU', (l) => formatValue(l.values.ispu?.value, 0), 'ispu'],
          ['PM2.5', (l) => formatValue(l.values.pm25?.value, 0), 'pm25'],
          ['PM10', (l) => formatValue(l.values.pm10?.value, 0), 'pm10'],
          ['Suhu udara', (l) => (wxById[l.station.id]?.temp != null ? `${formatValue(wxById[l.station.id].temp, 0)}°` : '—')],
        ]
      : [
          ['Suhu laut', (l) => formatValue(l.values.temp?.value, 1), 'temp'],
          ['Oksigen*', (l) => formatValue(l.values.do?.value, 1), 'do'],
          ['pH*', (l) => formatValue(l.values.ph?.value, 2), 'ph'],
        ];
  const dot = (l, key) => (key ? <i style={{ background: STATUS_HEX[assessValue(getParameter(key), l.values[key]?.value)] }} /> : null);
  return (
    <div className="xcompare">
      <label>
        Bandingkan dengan
        <select value={otherId || ''} onChange={(e) => setOtherId(e.target.value || null)}>
          <option value="">Pilih lokasi…</option>
          {options.map((l) => (
            <option key={l.station.id} value={l.station.id}>
              {l.station.short || l.station.name}
            </option>
          ))}
        </select>
      </label>
      {other && (
        <table>
          <thead>
            <tr>
              <th />
              <th>{latest.station.short || latest.station.name}</th>
              <th>{other.station.short || other.station.name}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, get, key]) => (
              <tr key={label}>
                <th>{label}</th>
                <td>
                  {dot(latest, key)}
                  {get(latest)}
                </td>
                <td>
                  {dot(other, key)}
                  {get(other)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {other && domain === 'ocean' && <p className="xmap__muted">* estimasi model SEAIR</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------
function SearchBox({ favs, onPick }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [places, setPlaces] = useState([]);
  const [busy, setBusy] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (q.trim().length < 2) {
      setPlaces([]);
      return undefined;
    }
    let alive = true;
    setBusy(true);
    const id = setTimeout(() => {
      geocode(q)
        .then((r) => alive && setPlaces(r))
        .catch(() => alive && setPlaces([]))
        .finally(() => alive && setBusy(false));
    }, 300);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [q]);

  useEffect(() => {
    const off = (e) => box.current && !box.current.contains(e.target) && setOpen(false);
    document.addEventListener('pointerdown', off);
    return () => document.removeEventListener('pointerdown', off);
  }, []);

  const needle = q.trim().toLowerCase();
  const stations = STATIONS.filter(
    (s) => !needle || `${s.name} ${s.area}`.toLowerCase().includes(needle)
  );

  const choose = (item) => {
    onPick(item);
    setOpen(false);
    setQ('');
  };

  return (
    <div className="xsearch" ref={box}>
      <Icon name="search" size={18} />
      <input
        type="search"
        value={q}
        placeholder="Cari lokasi, pantai, atau area…"
        aria-label="Cari lokasi"
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
          if (e.key === 'Enter') {
            const first = stations[0] || places[0];
            if (first) choose(first.domain ? first : makePlace(first));
          }
        }}
      />
      {open && (
        <div className="xsearch__menu" role="listbox">
          {!needle && favs.length > 0 && (
            <>
              <h4>Favorit</h4>
              {favs.map((f) => (
                <button key={f.id} role="option" onClick={() => choose(f.stationId ? getStation(f.stationId) : makePlace(f))}>
                  <Glyph name="star" size={15} />
                  <span>
                    <b>{f.name}</b>
                    <small>{f.area}</small>
                  </span>
                </button>
              ))}
            </>
          )}
          {stations.length > 0 && <h4>Lokasi pantau SEAIR</h4>}
          {stations.slice(0, needle ? 6 : 14).map((s) => (
            <button key={s.id} role="option" onClick={() => choose(s)}>
              <Icon name={s.domain === 'air' ? 'wind' : 'wave'} size={15} />
              <span>
                <b>{s.name}</b>
                <small>{s.area}</small>
              </span>
            </button>
          ))}
          {needle.length >= 2 && (
            <>
              <h4>Tempat lain {busy && <em>· mencari…</em>}</h4>
              {places.map((p) => (
                <button key={`${p.lat},${p.lng}`} role="option" onClick={() => choose(makePlace(p))}>
                  <Icon name="pin" size={15} />
                  <span>
                    <b>{p.name}</b>
                    <small>{p.area}</small>
                  </span>
                </button>
              ))}
              {!busy && places.length === 0 && <p className="xsearch__empty">Tidak ada tempat yang cocok.</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Empty state: shown until the user picks a spot
// ---------------------------------------------------------------------------
function EmptyHint({ onLocate }) {
  return (
    <div className="xempty">
      <span className="xempty__icon">
        <Icon name="pin" size={26} />
      </span>
      <h2>Pilih lokasi di peta</h2>
      <p>Ketuk atau klik satu titik mana saja di peta. SEAIR akan menampilkan kualitas udara, cuaca, tren 24 jam, dan saran untuk lokasi itu.</p>
      <ul>
        <li>
          <Icon name="search" size={15} /> Atau cari nama tempat di kotak pencarian
        </li>
        <li>
          <Glyph name="locate" size={15} /> Atau pakai lokasi Anda sekarang
        </li>
      </ul>
      <button className="xempty__btn" onClick={onLocate}>
        <Glyph name="locate" size={16} /> Gunakan lokasi saya
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
export default function ExploreMap() {
  const [params, setParams] = useSearchParams();
  // Nothing is selected until the user taps the map (or opens a shared link).
  const [target, setTarget] = useState(() => targetFromParams(params));
  const [refreshKey, setRefreshKey] = useState(0);
  const [alertOff, setAlertOff] = useState(false);
  const [recsOpen, setRecsOpen] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(true);
  const [whyOpen, setWhyOpen] = useState(null);
  const [compareOn, setCompareOn] = useState(false);
  const [compareId, setCompareId] = useState(null);
  const [favs, setFavs] = useState(readFavs);
  const [toast, setToast] = useState('');
  const mapRef = useRef(null);

  const { data: all } = useAsync(() => getLatestAll(), [refreshKey]);
  const { data: stationWx } = useAsync(() => getWeather(STATIONS).catch(() => null), [refreshKey]);
  const wxById = useMemo(() => {
    const out = {};
    if (stationWx) STATIONS.forEach((s, i) => (out[s.id] = stationWx[i]));
    return out;
  }, [stationWx]);
  const byId = useMemo(() => Object.fromEntries((all || []).map((l) => [l.station.id, l])), [all]);

  const isPlace = !!target?.place;
  const placeState = useAsync(() => (isPlace ? getPlaceLatest(target) : Promise.resolve(null)), [target, refreshKey]);
  const { data: placeWx } = useAsync(
    () => (isPlace ? getWeather([target]).then((r) => r[0]).catch(() => null) : Promise.resolve(null)),
    [target, refreshKey]
  );
  const latest = !target ? null : isPlace ? placeState.data : byId[target.id];
  const wx = !target ? null : isPlace ? placeWx : wxById[target.id];
  const { data: trend } = useAsync(
    () => (target ? getTrend(target, target.domain === 'air' ? 'ispu' : 'temp', 24) : Promise.resolve(null)),
    [target, refreshKey]
  );

  // Keep the URL shareable.
  useEffect(() => {
    const next = !target
      ? {}
      : isPlace
        ? { lat: target.lat.toFixed(4), lng: target.lng.toFixed(4), name: target.name }
        : { loc: target.id };
    setParams(next, { replace: true });
  }, [target, isPlace, setParams]);

  useEffect(() => {
    setCompareId(null);
    setWhyOpen(null);
  }, [target]);

  useEffect(() => {
    if (!toast) return undefined;
    const id = setTimeout(() => setToast(''), 2600);
    return () => clearTimeout(id);
  }, [toast]);

  // The alert follows the air reading at (or nearest to) the selected spot.
  const alertSource = useMemo(() => {
    if (!target) return null;
    if (latest?.station.domain === 'air') return latest;
    const air = (all || []).filter((l) => l.station.domain === 'air');
    if (!air.length) return null;
    return air.reduce((best, l) => (distanceKm(target, l.station) < distanceKm(target, best.station) ? l : best));
  }, [latest, all, target]);
  const alertIspu = alertSource?.values.ispu?.value;
  const showAlert = !alertOff && alertIspu != null && alertIspu > 100;
  useEffect(() => setAlertOff(false), [alertSource?.station.id]);

  const recs = useMemo(() => recommend(latest, all || [], 3), [latest, all]);
  const favId = target?.id;
  const isFav = favs.some((f) => f.id === favId);

  const pick = useCallback((t) => {
    setTarget(t);
    setSheetOpen(true);
  }, []);
  const pickPoint = useCallback((latlng) => pick(makePlace({ lat: latlng.lat, lng: latlng.lng })), [pick]);

  const toggleFav = () => {
    const next = isFav
      ? favs.filter((f) => f.id !== favId)
      : [...favs, { id: favId, name: target.short || target.name, area: target.area, lat: target.lat, lng: target.lng, stationId: target.place ? null : target.id }];
    setFavs(next);
    writeFavs(next);
    setToast(isFav ? 'Dihapus dari favorit' : 'Disimpan ke favorit');
  };

  const share = async () => {
    const url = window.location.href;
    const title = `Kondisi ${target.short || target.name} · SEAIR`;
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setToast('Tautan disalin');
    } catch {
      /* the user closed the share sheet */
    }
  };

  const locate = () => {
    if (!navigator.geolocation) {
      setToast('Browser ini tidak mendukung lokasi');
      return;
    }
    setToast('Mencari lokasi Anda…');
    navigator.geolocation.getCurrentPosition(
      (pos) => pick(makePlace({ lat: pos.coords.latitude, lng: pos.coords.longitude, name: 'Lokasi saya' })),
      () => setToast('Izin lokasi ditolak atau tidak tersedia'),
      { enableHighAccuracy: false, timeout: 10000 }
    );
  };

  const refresh = () => {
    refreshData();
    setRefreshKey((k) => k + 1);
    setToast('Memuat data terbaru dari Open-Meteo…');
  };

  return (
    <div className={`xmap ${sheetOpen ? '' : 'is-sheet-closed'}`}>
      <a href="#xmap-panel" className="skip-link">
        Lewati peta ke detail lokasi
      </a>

      <div className="xmap__map">
        <MapContainer
          center={target ? [target.lat, target.lng] : MAP_VIEWS.bay.center}
          zoom={MAP_VIEWS.bay.zoom}
          zoomControl={false}
          scrollWheelZoom
          className="xmap__leaflet"
          attributionControl
        >
          {/* OSM's public tiles are fine for a prototype; use a dedicated tile provider in production. */}
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Data: <a href="https://open-meteo.com/">Open-Meteo</a>'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            maxZoom={19}
          />
          <MapBridge mapRef={mapRef} target={target} onPick={pickPoint} />
          {/* Only the location the user picked gets a pin. */}
          {target && (
            <Marker
              position={[target.lat, target.lng]}
              icon={markerIcon(target, latest ? stationStatus(latest).color : '#2b8fb8', true)}
              zIndexOffset={1000}
            >
              <Tooltip direction="top" offset={[0, -42]} className="xmk-tip">
                <strong>{target.short || target.name}</strong>
                <span>{latest ? stationStatus(latest).label : 'Memuat…'}</span>
              </Tooltip>
            </Marker>
          )}
        </MapContainer>
      </div>

      {/* ---------- Top bar ---------- */}
      <header className="xmap__top">
        <Link to="/" className="xmap__brand" aria-label="Beranda SEAIR">
          <Logo size={30} />
        </Link>
        <SearchBox favs={favs} onPick={pick} />
        <button className="xicon-btn" onClick={refresh} aria-label="Muat ulang data" title="Muat ulang data">
          <Glyph name="refresh" />
        </button>
        <Link to="/" className="xmap__back">
          <Glyph name="back" size={16} /> Kembali ke situs
        </Link>
      </header>

      {/* ---------- Air-quality warning ---------- */}
      {showAlert && (
        <div className="xalert" role="status">
          <span className="xalert__icon">
            <Icon name="alert" size={22} />
          </span>
          <div>
            <span className="xalert__eyebrow">Peringatan kualitas udara · {alertSource.station.short || alertSource.station.name}</span>
            <strong>ISPU {Math.round(alertIspu)} · {ispuCategory(alertIspu).id}</strong>
            <p>{ispuCategory(alertIspu).tips.slice(0, 2).join(' ')}</p>
          </div>
          <button className="xicon-btn xicon-btn--ghost" onClick={() => setAlertOff(true)} aria-label="Tutup peringatan">
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      {/* ---------- Map controls ---------- */}
      <div className="xctrl" role="group" aria-label="Kontrol peta">
        <button className="xicon-btn" onClick={() => mapRef.current?.zoomIn()} aria-label="Perbesar">
          <Glyph name="plus" />
        </button>
        <button className="xicon-btn" onClick={() => mapRef.current?.zoomOut()} aria-label="Perkecil">
          <Glyph name="minus" />
        </button>
        <button
          className="xicon-btn"
          onClick={() => mapRef.current?.flyTo(MAP_VIEWS.bay.center, MAP_VIEWS.bay.zoom, { duration: 0.8 })}
          aria-label="Tampilkan seluruh Teluk Jakarta"
          title="Seluruh Teluk Jakarta"
        >
          <Glyph name="bay" />
        </button>
      </div>
      <button className="xlocate" onClick={locate}>
        <Glyph name="locate" /> Gunakan lokasi saya
      </button>

      {/* ---------- Dock: detail panel + recommendations ---------- */}
      <div className="xdock">
        <section id="xmap-panel" className="xpanel" aria-label="Detail lokasi" aria-live="polite">
          <button className="xpanel__handle" onClick={() => setSheetOpen((o) => !o)} aria-expanded={sheetOpen} aria-label={sheetOpen ? 'Ciutkan panel' : 'Buka panel'}>
            <span />
          </button>
          {!target ? (
            <EmptyHint onLocate={locate} />
          ) : (
          <DetailPanel
            latest={latest}
            wx={wx}
            trend={trend}
            loading={isPlace ? placeState.loading : !all}
            error={isPlace ? placeState.error : null}
            isFav={isFav}
            onFav={toggleFav}
            onShare={share}
            onClose={() => setTarget(null)}
            compare={
              latest ? (
                compareOn ? (
                  <CompareBox latest={latest} list={all || []} otherId={compareId} setOtherId={setCompareId} wxById={wxById} />
                ) : (
                  <button className="xdetail__compare" onClick={() => setCompareOn(true)}>
                    <Glyph name="compare" size={16} /> Bandingkan dengan lokasi lain
                  </button>
                )
              ) : null
            }
          />
          )}
        </section>

        {recs.length > 0 && (
          <section className={`xrecs ${recsOpen ? '' : 'is-closed'}`} aria-label="Rekomendasi lokasi">
            <header className="xrecs__head">
              <div>
                <h3>{latest.station.domain === 'air' ? 'Tempat dengan udara lebih sesuai' : 'Perairan dengan kondisi lebih baik'}</h3>
                <p>Diurutkan dari kondisi {latest.station.domain === 'air' ? 'udara' : 'air laut'} dan jarak.</p>
              </div>
              <button className="xicon-btn xicon-btn--ghost" onClick={() => setRecsOpen((o) => !o)} aria-expanded={recsOpen} aria-label={recsOpen ? 'Ciutkan rekomendasi' : 'Buka rekomendasi'}>
                <span className={recsOpen ? 'flip' : ''}>
                  <Glyph name="chevron" />
                </span>
              </button>
            </header>
            {recsOpen && (
              <div className="xrecs__list">
                {recs.map((r) => {
                  const s = r.latest.station;
                  const st = stationStatus(r.latest);
                  const temp = s.domain === 'air' ? wxById[s.id]?.temp : r.latest.values.temp?.value;
                  return (
                    <article key={s.id} className="xrec">
                      <button className="xrec__main" onClick={() => pick(s)}>
                        <span className="xrec__top">
                          <b>{s.short || s.name}</b>
                          <span className="xrec__score" style={{ '--tone': st.color }}>
                            {r.score}
                          </span>
                        </span>
                        <span className="xrec__meta">
                          {formatKm(r.dist)} · {r.label}
                        </span>
                        <span className="xrec__chips">
                          {s.domain === 'air' ? (
                            <span style={{ '--tone': st.color }}>ISPU {Math.round(r.latest.values.ispu?.value ?? 0)}</span>
                          ) : (
                            <span style={{ '--tone': st.color }}>{STATUS_LABEL[st.status] || '—'}</span>
                          )}
                          {temp != null && <span>{formatValue(temp, s.domain === 'air' ? 0 : 1)}°C</span>}
                        </span>
                      </button>
                      <button className="xrec__why" onClick={() => setWhyOpen(whyOpen === s.id ? null : s.id)} aria-expanded={whyOpen === s.id}>
                        <Icon name="info" size={14} /> Mengapa dipilih?
                      </button>
                      {whyOpen === s.id && <p className="xrec__reason">{r.reason}</p>}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      {toast && (
        <div className="xtoast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}
