import { dataMode } from '../../services/dataProvider.js';

const LIVE_TITLE =
  'Kualitas udara (PM2.5, PM10, CO, NO₂, SO₂, O₃, ISPU) dan suhu permukaan laut diambil langsung dari Open-Meteo. ' +
  'pH, oksigen terlarut, TSS, salinitas, dan klorofil-a belum tersedia di Open-Meteo, jadi masih berupa estimasi model SEAIR.';
const DEMO_TITLE = 'Nilai contoh buatan, bukan hasil pengukuran.';

/** Label sumber data yang menyertai setiap angka. */
export default function DemoBadge({ tone = 'light', className = '', compact = false }) {
  const isLive = dataMode !== 'demo';
  return (
    <span
      className={`demo-badge demo-badge--${tone} ${isLive ? 'demo-badge--live' : ''} ${className}`}
      title={isLive ? LIVE_TITLE : DEMO_TITLE}
    >
      {isLive ? (
        <i className="demo-badge__dot" aria-hidden="true" />
      ) : (
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M8 4.5v4.2M8 11.2v.3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )}
      {isLive ? (compact ? 'LIVE' : 'OPEN-METEO') : compact ? 'DEMO' : 'DATA DEMO'}
    </span>
  );
}
