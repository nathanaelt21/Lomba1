import { useEffect } from 'react';
import { prefersReducedMotion } from './gsap.js';

/** Controls that get a "water drop" ripple where they are pressed. */
const SELECTOR = [
  '.btn',
  '.chip',
  '.segmented button',
  '.nav__link',
  '.xicon-btn',
  '.xlocate',
  '.xempty__btn',
  '.xdetail__actions button',
  '.glossary-fab',
  '.back-to-top',
].join(',');

/**
 * One document-level listener: pressing any matching control spawns a
 * ripple span at the pointer, which removes itself when its animation ends.
 * Styling lives in enhancements.css (.ripple).
 */
export function useRipple() {
  useEffect(() => {
    if (prefersReducedMotion()) return undefined;
    const onDown = (e) => {
      if (e.button !== 0) return;
      const host = e.target.closest?.(SELECTOR);
      if (!host || host.disabled) return;
      const r = host.getBoundingClientRect();
      const size = Math.max(r.width, r.height) * 2.2;
      const dot = document.createElement('span');
      dot.className = 'ripple';
      dot.setAttribute('aria-hidden', 'true');
      dot.style.width = dot.style.height = `${size}px`;
      dot.style.left = `${e.clientX - r.left - size / 2}px`;
      dot.style.top = `${e.clientY - r.top - size / 2}px`;
      host.appendChild(dot);
      const clear = () => dot.remove();
      dot.addEventListener('animationend', clear, { once: true });
      setTimeout(clear, 900); // safety net
    };
    document.addEventListener('pointerdown', onDown, { passive: true });
    return () => document.removeEventListener('pointerdown', onDown);
  }, []);
}
