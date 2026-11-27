/* Sky illustrations: clouds, sun, birds. Flat cartoon style, palette-only. */

const CLOUD_SHAPES = {
  a: [
    ['c', 70, 62, 34],
    ['c', 118, 46, 42],
    ['c', 162, 66, 28],
    ['r', 36, 62, 154, 34],
  ],
  b: [
    ['c', 52, 66, 26],
    ['c', 92, 50, 36],
    ['c', 136, 42, 30],
    ['c', 172, 64, 24],
    ['r', 28, 64, 168, 32],
  ],
  c: [
    ['c', 80, 58, 30],
    ['c', 124, 60, 24],
    ['r', 50, 62, 100, 28],
  ],
};

function CloudShape({ shape, dy = 0 }) {
  return CLOUD_SHAPES[shape].map(([t, a, b, c, d], i) =>
    t === 'c' ? (
      <circle key={i} cx={a} cy={b + dy} r={c} />
    ) : (
      <rect key={i} x={a} y={b + dy} width={c} height={d} rx={d / 2} />
    )
  );
}

export function Cloud({ shape = 'a', className = '', style, tint = '#d6f0f7' }) {
  return (
    <svg viewBox="0 0 220 110" className={`ill-cloud ${className}`} style={style} aria-hidden="true">
      <g fill={tint}>
        <CloudShape shape={shape} dy={7} />
      </g>
      <g fill="#F8FCFA">
        <CloudShape shape={shape} />
      </g>
      <ellipse cx="104" cy="40" rx="14" ry="6" fill="#fff" opacity=".9" />
    </svg>
  );
}

export function Sun({ className = '', style }) {
  const rays = Array.from({ length: 12 }, (_, i) => i * 30);
  return (
    <svg viewBox="0 0 220 220" className={`ill-sun ${className}`} style={style} aria-hidden="true">
      <circle cx="110" cy="110" r="96" fill="#FFD98A" opacity=".18" />
      <circle cx="110" cy="110" r="74" fill="#FFD98A" opacity=".28" />
      <g className="ill-sun__rays">
        {rays.map((r) => (
          <rect key={r} x="104" y="14" width="12" height="26" rx="6" fill="#FFD98A" transform={`rotate(${r} 110 110)`} />
        ))}
      </g>
      <circle cx="110" cy="110" r="50" fill="#FFD98A" />
      <circle cx="110" cy="110" r="50" fill="#F4D6A0" opacity=".55" />
      <circle cx="96" cy="94" r="14" fill="#fff" opacity=".45" />
    </svg>
  );
}

export function Bird({ className = '', style }) {
  return (
    <svg viewBox="0 0 30 14" className={`ill-bird ${className}`} style={style} aria-hidden="true">
      <path
        className="ill-bird__wings"
        d="M2 9 Q8 1 15 8 Q22 1 28 9"
        fill="none"
        stroke="#073B4C"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Seagull: a chunkier bird with a white body, for scenes near the sea. */
export function Seagull({ className = '', style }) {
  return (
    <svg viewBox="0 0 64 34" className={`ill-gull ${className}`} style={style} aria-hidden="true">
      <g className="ill-gull__wings">
        <path d="M30 18 Q18 2 2 10 Q16 12 26 22z" fill="#F8FCFA" stroke="#073B4C" strokeWidth="2" strokeLinejoin="round" />
        <path d="M34 18 Q46 2 62 10 Q48 12 38 22z" fill="#E9F7F2" stroke="#073B4C" strokeWidth="2" strokeLinejoin="round" />
        <path d="M2 10 Q6 9 9 10.5" stroke="#073B4C" strokeWidth="3" strokeLinecap="round" fill="none" />
        <path d="M62 10 Q58 9 55 10.5" stroke="#073B4C" strokeWidth="3" strokeLinecap="round" fill="none" />
      </g>
      <ellipse cx="32" cy="21" rx="11" ry="6" fill="#F8FCFA" stroke="#073B4C" strokeWidth="2" />
      <circle cx="42" cy="18" r="4.5" fill="#F8FCFA" stroke="#073B4C" strokeWidth="2" />
      <path d="M46 18 l6 1.5 -6 1.5z" fill="#F4B860" />
      <circle cx="43.4" cy="17.2" r="1" fill="#073B4C" />
    </svg>
  );
}

/**
 * A loose flock of birds. `size` scales the whole group; each bird flaps on
 * its own phase so the group never looks mechanical.
 */
const FLOCK_LAYOUT = [
  [0, 18, 1],
  [34, 4, 0.8],
  [30, 34, 0.75],
  [64, 0, 0.6],
  [58, 46, 0.6],
  [92, 22, 0.5],
];
export function Flock({ count = 5, size = 30, className = '', style }) {
  return (
    <div className={`ill-flock ${className}`} style={{ width: size * 4, height: size * 2.2, ...style }} aria-hidden="true">
      {FLOCK_LAYOUT.slice(0, count).map(([x, y, s], i) => (
        <span key={i} style={{ left: (x / 30) * size, top: (y / 30) * size, width: size * s, '--flap-delay': `${-i * 0.23}s` }}>
          <Bird style={{ width: '100%' }} />
        </span>
      ))}
    </div>
  );
}

/** Low distant island with palms, sits on the horizon line. */
export function Island({ className = '', style }) {
  return (
    <svg viewBox="0 0 260 80" className={`ill-island ${className}`} style={style} aria-hidden="true">
      <path d="M0 80 Q40 46 96 44 Q150 30 196 52 Q232 60 260 80z" fill="#9FD8CF" />
      <path d="M30 80 Q70 58 118 56 Q170 50 220 80z" fill="#7CC7BC" />
      <g stroke="#3B8F86" strokeWidth="4" strokeLinecap="round" fill="none">
        <path d="M120 50 Q124 30 118 14" />
        <path d="M150 46 Q150 32 156 20" />
      </g>
      <g fill="#3B8F86">
        <path d="M118 14 q-16 -4 -24 6 q12 -2 24 -6z" />
        <path d="M118 14 q14 -8 24 0 q-12 -1 -24 0z" />
        <path d="M118 14 q-6 -12 2 -16 q-2 8 -2 16z" />
        <path d="M156 20 q-14 -6 -22 2 q10 0 22 -2z" />
        <path d="M156 20 q12 -8 22 -2 q-10 0 -22 2z" />
      </g>
    </svg>
  );
}
