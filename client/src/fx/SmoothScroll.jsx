import gsap from 'gsap';
import Lenis from 'lenis';
import { useEffect } from 'react';
import { finePointer, reducedMotion } from './env.js';

// Inertia smooth scrolling for mouse wheels and trackpads (Lenis on the GSAP ticker).
// Touch screens keep their native momentum scrolling. Anything that scrolls on its own
// (modals, code panels, maps, lists) keeps normal wheel scrolling.
let lenis = null;

export function scrollToTop() {
  if (lenis) lenis.scrollTo(0, { immediate: true, force: true });
  else window.scrollTo(0, 0);
}

const OWN_SCROLL = '.modal, .modal-back, .cfm-backdrop, .intro, .leaflet-container, [data-lenis-prevent]';

function keepNative(node) {
  if (!(node instanceof HTMLElement) || node === document.body || node === document.documentElement) return false;
  if (node.matches(OWN_SCROLL)) return true;
  if (node.scrollHeight <= node.clientHeight + 1) return false;
  return /(auto|scroll)/.test(getComputedStyle(node).overflowY);
}

export default function SmoothScroll() {
  useEffect(() => {
    if (reducedMotion() || !finePointer()) return undefined;
    lenis = new Lenis({
      duration: 1.1,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 1,
      prevent: keepNative,
    });
    const raf = (time) => lenis?.raf(time * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(raf);
      lenis?.destroy();
      lenis = null;
    };
  }, []);
  return null;
}
