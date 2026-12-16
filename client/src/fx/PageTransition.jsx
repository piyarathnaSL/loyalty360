import { AnimatePresence, motion } from 'framer-motion';
import { reducedMotion } from './env.js';
import { scrollToTop } from './SmoothScroll.jsx';

// Page entrances. `direction` is 1 (forwards / down the menu) or -1 (back / up); `enter`
// picks the style for the section being opened (fx/spatial.js):
//   swing  the old page tilts away into depth, the new one swings in from that side (default)
//   slide  a crisp horizontal slide, no tilt (POS, customers: dense, data-first pages)
//   rise   the page rises towards you out of perspective (rewards, campaigns)
//   holo   a holographic scale-reveal with a scan-line sweep (insights, QR; fx.css)
// The cards inside then build in with a matching motion (fx/Interactions.jsx). Every style
// ends at `transform: none`, so tables and text are pixel-crisp once the page is at rest.
const EASE_OUT = [0.16, 1, 0.3, 1];
const EASE_IN = [0.7, 0, 0.84, 0];

// the page pivots around the middle of what is on screen, not the top of a long page
const pivot = () => `${Math.round(window.scrollY + window.innerHeight / 2)}px`;

const FROM = {
  swing: (d) => ({ opacity: 0, x: d * 80, y: 18, z: -180, rotateY: d * -10, rotateX: 3, scale: 1 }),
  slide: (d) => ({ opacity: 0, x: d * 56, y: 0, z: 0, rotateY: 0, rotateX: 0, scale: 1 }),
  rise: () => ({ opacity: 0, x: 0, y: 70, z: -160, rotateY: 0, rotateX: 12, scale: 1 }),
  holo: () => ({ opacity: 0, x: 0, y: 0, z: 0, rotateY: 0, rotateX: 0, scale: 0.955 }),
};
const DURATION = { swing: 0.75, slide: 0.5, rise: 0.85, holo: 0.7 };

const variants = {
  initial: ({ d, enter }) =>
    reducedMotion() ? { opacity: 0 } : { ...(FROM[enter] || FROM.swing)(d), originY: pivot() },
  enter: ({ enter }) => ({
    opacity: 1,
    x: 0,
    y: 0,
    z: 0,
    rotateY: 0,
    rotateX: 0,
    scale: 1,
    transition: { duration: reducedMotion() ? 0.25 : DURATION[enter] || 0.75, ease: EASE_OUT, opacity: { duration: 0.45 }, originY: { duration: 0 } },
  }),
  // the old page leaves in the style of the one coming in
  exit: ({ d, enter }) => {
    if (reducedMotion()) return { opacity: 0, transition: { duration: 0.2 } };
    const out = {
      slide: { x: d * -40 },
      rise: { y: -24, z: -140, rotateX: -6 },
      holo: { scale: 1.03 },
    }[enter] || { x: d * -70, z: -220, rotateY: d * 8 };
    return { opacity: 0, ...out, originY: pivot(), transition: { duration: enter === 'slide' ? 0.22 : 0.32, ease: EASE_IN, originY: { duration: 0 } } };
  },
};

// Adds the 3D perspective only while moving: once a page is at rest its transform is
// `none`, so fixed-position modals, sticky bars and measurements inside it behave normally.
const withPerspective = (_, generated) => (generated ? `perspective(1600px) ${generated}` : 'none');

// Charts and the dashboard's docking card measure themselves on resize
const settled = (def) => def === 'enter' && window.dispatchEvent(new Event('resize'));

export default function PageTransition({ routeKey, direction = 1, enter = 'swing', initial = true, className = 'page', children }) {
  const custom = { d: direction, enter };
  return (
    <AnimatePresence mode="wait" custom={custom} initial={initial} onExitComplete={scrollToTop}>
      <motion.div
        key={routeKey}
        className={className}
        data-enter={enter}
        data-dir={direction}
        custom={custom}
        variants={variants}
        initial="initial"
        animate="enter"
        exit="exit"
        transformTemplate={withPerspective}
        onAnimationComplete={settled}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
