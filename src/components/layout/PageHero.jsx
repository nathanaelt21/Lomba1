import { useRef } from 'react';
import EngineCanvas from '../interactive/EngineCanvas.jsx';
import { WindField } from '../../animations/windField.js';
import { WaveSurface } from '../../animations/waveSurface.js';
import { Cloud, Sun, Flock, Seagull, Island } from '../illustrations/Sky.jsx';
import { Boat } from '../illustrations/SeaObjects.jsx';
import {
  Fish,
  FishSchool,
  Jellyfish,
  Turtle,
  Starfish,
  Seaweed,
  BranchCoral,
  BrainCoral,
  FanCoral,
  Rock,
  Bubbles,
  LightRays,
} from '../illustrations/Underwater.jsx';
import './PageHero.css';

const DEEP_SWIMMERS = [
  { color: 'coral', top: '22%', w: 84, dur: 26, delay: -6 },
  { extra: true, color: 'glass', top: '36%', w: 62, dur: 31, delay: -14, dir: 'left' },
  { extra: true, school: true, color: 'sky', top: '14%', w: 22, count: 9, dur: 40, delay: -22, opacity: 0.85 },
  { extra: true, color: 'sand', top: '50%', w: 46, dur: 19, delay: -3 },
  { turtle: true, top: '42%', w: 130, dur: 58, delay: -36 },
  { color: 'sky', top: '62%', w: 56, dur: 24, delay: -11, dir: 'left' },
  { extra: true, school: true, color: 'sand', top: '58%', w: 18, count: 7, dur: 33, delay: -5, dir: 'left' },
  { color: 'coral', top: '70%', w: 40, dur: 17, delay: -9 },
  { extra: true, color: 'glass', top: '28%', w: 36, dur: 22, delay: -18, dir: 'left', opacity: 0.6 },
  { extra: true, color: 'sand', top: '8%', w: 30, dur: 28, delay: -1, opacity: 0.55 },
];

const SHALLOW_FISH = [
  { color: 'sky', top: '66%', w: 40, dur: 22, delay: -4 },
  { school: true, color: 'glass', top: '76%', w: 16, count: 7, dur: 30, delay: -16, dir: 'left' },
  { color: 'coral', top: '84%', w: 34, dur: 18, delay: -9, dir: 'left' },
  { color: 'sand', top: '72%', w: 28, dur: 26, delay: -20 },
];

/**
 * Illustrated header for inner pages, sharing the landing page's world.
 *  variant="sky"     → atmosphere with interactive wind (Air)
 *  variant="deep"    → underwater with fish & rays (Ocean)
 *  variant="surface" → horizon with interactive waves (Explore, Insights, About)
 */
export default function PageHero({ variant = 'surface', eyebrow, title, children, aside }) {
  const box = useRef(null);
  const wind = useRef(null);
  const wave = useRef(null);
  const waveBox = useRef(null);
  const boat = useRef(null);
  const setFloaters = (engine) => engine.setFloaters([{ el: boat.current, x: 0.8, layer: 1, sink: 0.8 }]);

  const local = (e, el) => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, r };
  };
  const onMove = (e) => {
    if (wind.current) {
      const p = local(e, box.current);
      wind.current.pointerMove(p.x, p.y);
    }
    if (e.buttons && wave.current) {
      const p = local(e, waveBox.current);
      if (p.y > 0) wave.current.drag(p.x, p.y, e.movementX, e.movementY);
    }
  };
  const onDown = (e) => {
    if (e.target.closest('a, button, input, select')) return;
    if (wind.current) {
      const p = local(e, box.current);
      wind.current.gust(p.x, p.y);
    }
    if (wave.current) {
      const p = local(e, waveBox.current);
      if (p.y > p.r.height * 0.25) wave.current.ripple(p.x, p.y);
    }
  };

  return (
    <header
      className={`page-hero page-hero--${variant}`}
      ref={box}
      onPointerMove={onMove}
      onPointerDown={onDown}
      onPointerLeave={() => wind.current?.pointerLeave()}
    >
      <div className="page-hero__art" aria-hidden="true">
        {variant === 'sky' && (
          <>
            <Sun className="page-hero__sun" />
            <div className="drift" style={{ top: '18%', '--dur': '90s', '--delay': '-20s' }}>
              <Cloud shape="a" style={{ width: 260 }} />
            </div>
            <div className="drift" style={{ top: '52%', '--dur': '120s', '--delay': '-80s' }}>
              <Cloud shape="b" style={{ width: 200, opacity: 0.85 }} />
            </div>
            <div className="drift" style={{ top: '70%', '--dur': '150s', '--delay': '-40s' }}>
              <Cloud shape="c" style={{ width: 150, opacity: 0.7 }} />
            </div>
            <div className="glide page-hero__flyer" style={{ top: '26%', '--dur': '38s', '--delay': '-12s' }}>
              <Flock size={26} count={6} />
            </div>
            <div className="glide glide--left" style={{ top: '60%', '--dur': '46s', '--delay': '-30s' }}>
              <Flock size={20} count={4} />
            </div>
            <div className="glide" style={{ top: '42%', '--dur': '55s', '--delay': '-4s' }}>
              <Seagull style={{ width: 58 }} />
            </div>
            <EngineCanvas Engine={WindField} ref={wind} className="page-hero__canvas" options={{ density: 0.8 }} />
          </>
        )}
        {variant === 'deep' && (
          <>
            <LightRays count={8} />
            <Bubbles count={24} seed={31} />
            {DEEP_SWIMMERS.map((f, i) => (
              <div
                key={i}
                className={`swim ${f.dir === 'left' ? 'swim--left' : ''} ${f.extra ? 'page-hero__extra' : ''}`}
                style={{ top: f.top, '--dur': `${f.dur}s`, '--delay': `${f.delay}s`, opacity: f.opacity ?? 1 }}
              >
                {f.school ? (
                  <FishSchool color={f.color} size={f.w} count={f.count} />
                ) : f.turtle ? (
                  <Turtle style={{ width: f.w }} />
                ) : (
                  <Fish color={f.color} style={{ width: f.w }} />
                )}
              </div>
            ))}
            <Jellyfish className="page-hero__jelly page-hero__jelly--1" />
            <Jellyfish className="page-hero__jelly page-hero__jelly--2" color="#C9B8F2" />
            <div className="page-hero__seabed">
              <div className="page-hero__sand" />
              <Rock className="page-hero__rock page-hero__rock--1" color="#0A4D61" />
              <Rock className="page-hero__rock page-hero__rock--2" color="#0E5C70" />
              <Seaweed className="page-hero__bed page-hero__bed--w1" color="#087E8B" height={200} />
              <FanCoral className="page-hero__bed page-hero__bed--fan" />
              <BranchCoral className="page-hero__bed page-hero__bed--c1" />
              <Seaweed className="page-hero__bed page-hero__bed--w2" color="#70D6CE" height={140} blades={2} />
              <BrainCoral className="page-hero__bed page-hero__bed--brain" />
              <BranchCoral className="page-hero__bed page-hero__bed--c2" color="#F4D6A0" tip="#FCEBCB" />
              <Seaweed className="page-hero__bed page-hero__bed--w3" color="#18A6A6" height={170} />
              <Starfish className="page-hero__bed page-hero__bed--s1" />
              <Starfish className="page-hero__bed page-hero__bed--s2" color="#FF927E" />
              <Seaweed className="page-hero__bed page-hero__bed--w4" color="#3DBDB6" height={120} blades={2} />
            </div>
          </>
        )}
        {variant === 'surface' && (
          <>
            <div className="drift" style={{ top: '14%', '--dur': '100s', '--delay': '-30s' }}>
              <Cloud shape="c" style={{ width: 180 }} />
            </div>
            <div className="drift" style={{ top: '30%', '--dur': '140s', '--delay': '-90s' }}>
              <Cloud shape="a" style={{ width: 240, opacity: 0.8 }} />
            </div>
            <div className="drift" style={{ top: '6%', '--dur': '170s', '--delay': '-120s' }}>
              <Cloud shape="b" style={{ width: 140, opacity: 0.65 }} />
            </div>
            <Sun className="page-hero__sun page-hero__sun--low" />
            <div className="glide page-hero__flyer" style={{ top: '20%', '--dur': '42s', '--delay': '-21s' }}>
              <Flock size={24} count={6} />
            </div>
            <div className="glide glide--left" style={{ top: '40%', '--dur': '50s', '--delay': '-26s' }}>
              <Flock size={18} count={4} />
            </div>
            <div className="glide" style={{ top: '46%', '--dur': '34s', '--delay': '-20s' }}>
              <Seagull style={{ width: 54 }} />
            </div>
            <div className="glide glide--left" style={{ top: '12%', '--dur': '60s', '--delay': '-44s' }}>
              <Seagull style={{ width: 40 }} />
            </div>
            <Island className="page-hero__island" />
            <div className="page-hero__waves" ref={waveBox}>
              <EngineCanvas Engine={WaveSurface} ref={wave} className="page-hero__canvas" onReady={setFloaters} />
              <div className="page-hero__boat" ref={boat} style={{ left: '80%' }}>
                <Boat />
              </div>
              <div className="page-hero__shallows">
                {SHALLOW_FISH.map((f, i) => (
                  <div
                    key={i}
                    className={`swim ${f.dir === 'left' ? 'swim--left' : ''}`}
                    style={{ top: f.top, '--dur': `${f.dur}s`, '--delay': `${f.delay}s` }}
                  >
                    {f.school ? <FishSchool color={f.color} size={f.w} count={f.count} /> : <Fish color={f.color} style={{ width: f.w }} />}
                  </div>
                ))}
              </div>
              <div className="leap" style={{ left: '34%', top: '44%', '--dur': '8s', '--delay': '-2s' }}>
                <Fish color="coral" style={{ width: 44 }} />
              </div>
              <div className="leap" style={{ left: '62%', top: '50%', '--dur': '11s', '--delay': '-7s' }}>
                <Fish color="sand" style={{ width: 34 }} />
              </div>
            </div>
          </>
        )}
      </div>
      <div className="container page-hero__inner">
        <div className="page-hero__copy">
          {eyebrow && <span className="eyebrow">{eyebrow}</span>}
          <h1>{title}</h1>
          {children && <p className="page-hero__lede">{children}</p>}
        </div>
        {aside && <div className="page-hero__aside">{aside}</div>}
      </div>
    </header>
  );
}
