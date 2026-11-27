import { useEffect } from 'react';
import { prefersReducedMotion } from './gsap.js';

const CLASSES = ['reveal', 'reveal--up', 'reveal--left', 'reveal--right', 'reveal--scale', 'is-in'];

/**
 * Elements that reveal automatically even without a data-reveal attribute.
 * Siblings get a small stagger so grids "deal" their cards in one by one.
 */
const AUTO = [
  '.card',
  '.param-card',
  '.station-card',
  '.insight-card',
  '.goal-card',
  '.action-card',
  '.table-wrap',
  '.tips li',
  '.links li',
].join(',');
/** Never auto-animate inside these (GSAP hero, illustrated headers, maps). */
const AUTO_SKIP = '.journey, .page-hero, .leaflet-container, .no-auto-reveal';

function tagAuto(root) {
  root.querySelectorAll(AUTO).forEach((el) => {
    if (el.dataset.reveal !== undefined || el.dataset.revealReady) return;
    if (el.closest(AUTO_SKIP)) return;
    // A revealed ancestor already moves this element; don't animate twice.
    if (el.parentElement?.closest('[data-reveal]')) return;
    const sibs = el.parentElement ? [...el.parentElement.children].filter((c) => c.matches(AUTO)) : [el];
    const i = Math.max(0, sibs.indexOf(el));
    el.dataset.reveal = 'auto';
    if (!el.dataset.revealDelay) el.dataset.revealDelay = String(Math.min(i, 5) * 0.08);
  });
}

/**
 * Section headings get a persistent `in-view` class the first time they are
 * seen; CSS uses it for small flourishes (the eyebrow bar grows in).
 */
function watchHeadings(root) {
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add('in-view');
        io.unobserve(e.target);
      }),
    { rootMargin: '0px 0px -10% 0px' }
  );
  const scan = () =>
    root.querySelectorAll('.section-heading:not(.in-view), .eyebrow:not(.in-view)').forEach((el) => {
      if (el.closest('.page-hero, .journey')) el.classList.add('in-view');
      else io.observe(el);
    });
  scan();
  return { io, scan };
}

/**
 * Fades/slides in every [data-reveal] element inside `scopeRef` as it enters
 * the viewport (CSS transitions, see global.css).
 *   data-reveal="left" | "right" | "scale" | "" (up), data-reveal-delay="0.1"
 *
 * - IntersectionObserver: no cached scroll positions, so content that loads
 *   asynchronously and changes the page height is handled correctly.
 * - MutationObserver: elements rendered later are picked up automatically.
 * - Nothing is hidden unless JS runs, and reduced-motion users see no motion.
 */
export function useReveal(scopeRef) {
  useEffect(() => {
    const root = scopeRef.current;
    if (!root || prefersReducedMotion() || !('IntersectionObserver' in window)) return;
    const narrow = window.innerWidth < 760; // side slides would widen the page on phones

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const el = entry.target;
          io.unobserve(el);
          el.style.transitionDelay = `${Number(el.dataset.revealDelay || 0)}s`;
          el.classList.add('is-in');
          let finished = false;
          const done = () => {
            if (finished) return;
            finished = true;
            el.removeEventListener('transitionend', onEnd);
            el.classList.remove(...CLASSES);
            el.style.transitionDelay = '';
            el.dataset.revealReady = 'done';
          };
          // transitionend bubbles: ignore transitions of child elements (hover
          // effects, chips…) and wait for the element's own transform.
          const onEnd = (e) => {
            if (e.target === el && e.propertyName === 'transform') done();
          };
          el.addEventListener('transitionend', onEnd);
          setTimeout(done, 1600 + Number(el.dataset.revealDelay || 0) * 1000); // safety net
        });
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.01 }
    );

    const prep = (el) => {
      if (el.dataset.revealReady) return;
      let kind = el.dataset.reveal;
      if (!['left', 'right', 'scale'].includes(kind)) kind = 'up'; // bare attribute arrives as "true"
      if (narrow && (kind === 'left' || kind === 'right')) kind = 'up';
      el.dataset.revealReady = 'pending';
      el.classList.add('reveal', `reveal--${kind}`);
      io.observe(el);
    };

    root.classList.add('anim-on');
    const headings = watchHeadings(root);
    tagAuto(root);
    root.querySelectorAll('[data-reveal]').forEach(prep);
    const mo = new MutationObserver(() => {
      tagAuto(root);
      root.querySelectorAll('[data-reveal]:not([data-reveal-ready])').forEach(prep);
      headings.scan();
    });
    mo.observe(root, { childList: true, subtree: true });

    return () => {
      io.disconnect();
      mo.disconnect();
      headings.io.disconnect();
      root.classList.remove('anim-on');
      root.querySelectorAll('[data-reveal-ready="pending"]').forEach((el) => {
        el.classList.remove(...CLASSES);
        delete el.dataset.revealReady;
      });
    };
  }, [scopeRef]);
}
