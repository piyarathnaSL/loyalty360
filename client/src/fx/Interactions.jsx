import { useEffect } from 'react';
import { finePointer, reducedMotion } from './env.js';

// Site-wide pointer and scroll effects, added with delegated listeners so no page needs
// to change: a cursor spotlight on cards and buttons, 3D tilt on stat cards and the login
// card, magnetic primary buttons, click ripples, and cards rising into place in 3D as they
// scroll into view.

const SPOT = '.card, .btn, .reward-tile, .seg, .nav a';
const TILT = '[data-tilt], .card.stat, .reward-tile:not(.locked)';
const MAGNET = '.btn.primary.lg, .demo-btns .btn, [data-magnetic]';
const MAX_TILT = 7;

// ---------- reveal on scroll ----------
const REVEAL = '.card, .reward-tile';
const SKIP = '.universe, .hero-dock, .modal, .modal-back, .cfm-backdrop, .intro, .card .card, .toasts, [data-no-reveal]';
const seen = new WeakSet();

// each section's cards build in to match its page entrance (fx/PageTransition.jsx `enter`);
// only `backwards` fill, so nothing (transform, filter) is left on a card once it's in place
const BUILD = {
  swing: () => [
    [{ opacity: 0, transform: 'perspective(1000px) translate3d(0, 34px, -60px) rotateX(-10deg)' }, { opacity: 1, transform: 'none' }],
    800,
  ],
  rise: () => [
    [{ opacity: 0, transform: 'perspective(900px) translate3d(0, 64px, -140px) rotateX(-18deg)' }, { opacity: 1, transform: 'none' }],
    950,
  ],
  slide: (dir) => [
    [{ opacity: 0, transform: `translate3d(${dir * 28}px, 0, 0)` }, { opacity: 1, transform: 'none' }],
    520,
  ],
  holo: () => [
    [
      { opacity: 0, transform: 'scale(0.96)', filter: 'brightness(1.9) saturate(0.3)' },
      { opacity: 0.85, offset: 0.45, filter: 'brightness(1.3) saturate(0.8)' },
      { opacity: 1, transform: 'none', filter: 'none' },
    ],
    760,
  ],
};

function riseIn(el, delay) {
  const page = el.closest('[data-enter]');
  const [frames, duration] = (BUILD[page?.dataset.enter] || BUILD.swing)(Number(page?.dataset.dir) || 1);
  el.animate(frames, { duration, delay, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'backwards' });
}

function setupReveal() {
  const io = new IntersectionObserver(
    (entries) => {
      let n = 0;
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        e.target.removeAttribute('data-reveal');
        riseIn(e.target, Math.min(n++, 6) * 70);
      }
    },
    { rootMargin: '0px 0px -6% 0px', threshold: 0.08 },
  );

  const scan = () => {
    const vh = window.innerHeight;
    let n = 0;
    document.querySelectorAll(REVEAL).forEach((el) => {
      if (seen.has(el)) return;
      seen.add(el);
      if (el.closest(SKIP) || !el.isConnected) return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return; // hidden
      if (r.top < vh * 0.94) {
        riseIn(el, Math.min(n++, 8) * 60); // on screen now: build in, one after another
      } else {
        el.setAttribute('data-reveal', 'wait'); // below the fold: wait until scrolled to
        io.observe(el);
      }
    });
  };

  let queued = false;
  const mo = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      scan();
    });
  });
  mo.observe(document.getElementById('root'), { childList: true, subtree: true });
  scan();
  return () => {
    mo.disconnect();
    io.disconnect();
    document.querySelectorAll('[data-reveal]').forEach((el) => el.removeAttribute('data-reveal'));
  };
}

// ---------- pointer effects ----------
function setupPointer() {
  let tilted = null;
  let magnet = null;
  let last = null;
  let raf = 0;

  const release = (el, props) => props.forEach((p) => el.style.removeProperty(p));

  const apply = () => {
    raf = 0;
    const e = last;
    if (!e) return;
    const t = e.target instanceof Element ? e.target : null;

    const spot = t?.closest(SPOT);
    if (spot) {
      const r = spot.getBoundingClientRect();
      spot.style.setProperty('--mx', `${e.clientX - r.left}px`);
      spot.style.setProperty('--my', `${e.clientY - r.top}px`);
    }

    const tilt = t?.closest(TILT);
    if (tilted && tilted !== tilt) {
      tilted.classList.remove('is-tilting');
      release(tilted, ['--tx', '--ty']);
    }
    tilted = tilt;
    if (tilt) {
      const r = tilt.getBoundingClientRect();
      const max = Number(tilt.dataset.tilt) || (tilt.classList.contains('reward-tile') ? 5 : MAX_TILT);
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      tilt.classList.add('is-tilting');
      tilt.style.setProperty('--tx', `${(-py * max).toFixed(2)}deg`);
      tilt.style.setProperty('--ty', `${(px * max).toFixed(2)}deg`);
    }

    const mag = t?.closest(MAGNET);
    if (magnet && magnet !== mag) release(magnet, ['--mgx', '--mgy']);
    magnet = mag;
    if (mag && !mag.disabled) {
      const r = mag.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      mag.style.setProperty('--mgx', `${(dx * 0.18).toFixed(1)}px`);
      mag.style.setProperty('--mgy', `${(dy * 0.28).toFixed(1)}px`);
    }
  };

  const onMove = (e) => {
    last = e;
    if (!raf) raf = requestAnimationFrame(apply);
  };
  const onLeave = () => {
    last = null;
    if (tilted) {
      tilted.classList.remove('is-tilting');
      release(tilted, ['--tx', '--ty']);
      tilted = null;
    }
    if (magnet) {
      release(magnet, ['--mgx', '--mgy']);
      magnet = null;
    }
  };

  document.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  return () => {
    cancelAnimationFrame(raf);
    document.removeEventListener('pointermove', onMove);
    document.documentElement.removeEventListener('pointerleave', onLeave);
  };
}

// Click ripple from the press point (touch too)
function setupRipple() {
  const onDown = (e) => {
    const btn = e.target instanceof Element ? e.target.closest('.btn') : null;
    if (!btn || btn.disabled) return;
    const r = btn.getBoundingClientRect();
    btn.style.setProperty('--rx', `${e.clientX - r.left}px`);
    btn.style.setProperty('--ry', `${e.clientY - r.top}px`);
    btn.classList.remove('rippling');
    void btn.offsetWidth; // restart the animation
    btn.classList.add('rippling');
  };
  const onEnd = (e) => {
    if (e.animationName === 'btnRipple') e.target.classList.remove('rippling');
  };
  document.addEventListener('pointerdown', onDown, { passive: true });
  document.addEventListener('animationend', onEnd);
  return () => {
    document.removeEventListener('pointerdown', onDown);
    document.removeEventListener('animationend', onEnd);
  };
}

export default function Interactions() {
  useEffect(() => {
    const off = [setupRipple()];
    if (finePointer()) off.push(setupPointer());
    if (!reducedMotion() && 'IntersectionObserver' in window && Element.prototype.animate) off.push(setupReveal());
    return () => off.forEach((fn) => fn());
  }, []);
  return null;
}
