import { SkipForward } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createRings, drawRings, fitCanvas } from '../lib/goldRings.js';

const SEEN_KEY = 'l360_intro_seen';
const DURATION = 5600; // ms until the intro starts fading out
const WORD = 'LOYALTY';
// Timeline (seconds)
const ASSEMBLED = 1.8; // scattered sparks have flown in and formed the 3D rings
const SHRINK_AT = 2.5; // rings start closing in around the logo
const SHRUNK = 3.1; // rings now form a halo around the logo

function alreadySeen() {
  try {
    return sessionStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const easeOut = (x) => 1 - Math.pow(1 - x, 3);
const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// Thousands of gold sparks fly in from every side and lock into a spinning 3D gyroscope,
// which then closes in around the Loyalty360 mark with a flash. The wordmark builds
// letter by letter while "360" counts up. Shown once per browser session.
export default function Intro() {
  const [stage, setStage] = useState(() => {
    if (alreadySeen()) return 'gone';
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return 'gone';
    return 'playing';
  });
  const [count, setCount] = useState(0);
  const canvas = useRef(null);
  const logo = useRef(null);

  const finish = () => {
    try {
      sessionStorage.setItem(SEEN_KEY, '1');
    } catch {
      /* private mode */
    }
    setStage((s) => (s === 'playing' ? 'leaving' : s));
  };

  useEffect(() => {
    if (stage !== 'leaving') return;
    const t = setTimeout(() => setStage('gone'), 900);
    return () => clearTimeout(t);
  }, [stage]);

  const visible = stage !== 'gone';
  useEffect(() => {
    if (!visible) return;
    const done = setTimeout(finish, DURATION);
    const c = canvas.current;
    const ctx = c.getContext('2d');
    let size = fitCanvas(c, ctx);
    const onResize = () => (size = fitCanvas(c, ctx));
    window.addEventListener('resize', onResize);
    const model = createRings(window.innerWidth < 700 ? 420 : 750, 220);
    const start = performance.now();
    let raf;
    let lastCount = -1;

    const frame = (now) => {
      const t = (now - start) / 1000;
      const { w, h } = size;
      const box = logo.current?.getBoundingClientRect();
      const cx = box ? box.left + box.width / 2 : w / 2;
      const cy = box ? box.top + box.height / 2 : h / 2;
      const big = Math.min(w * 0.36, h * 0.36, 380);
      const halo = box ? box.width * 0.78 : 120;
      const shrink = easeInOut(clamp01((t - SHRINK_AT) / (SHRUNK - SHRINK_AT)));

      ctx.clearRect(0, 0, w, h);
      // flash as the rings snap onto the logo
      const flash = Math.max(0, 1 - Math.abs(t - SHRUNK) / 0.35);
      if (flash > 0) {
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, big * 1.6);
        g.addColorStop(0, `rgba(255,240,190,${0.55 * flash})`);
        g.addColorStop(0.4, `rgba(234,179,8,${0.18 * flash})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }
      drawRings(ctx, w, h, model, {
        cx,
        cy,
        R: big + (halo - big) * shrink,
        t,
        assemble: easeOut(clamp01(t / ASSEMBLED)),
        spin: 2.4 * Math.max(0, 1 - t / ASSEMBLED) + 1.6 * shrink * Math.max(0, 1 - (t - SHRUNK) / 1.2),
        alpha: 1 - 0.35 * clamp01((t - SHRUNK) / 1.5),
        stars: true,
      });

      const n = Math.round(360 * easeOut(clamp01((t - 3.3) / 0.9)));
      if (n !== lastCount) {
        lastCount = n;
        setCount(n);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      clearTimeout(done);
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (!visible) return null;

  return (
    <div className={`intro ${stage === 'leaving' ? 'leaving' : ''}`} role="dialog" aria-label="Loyalty360 intro">
      <div className="intro-glow" />
      <div className="intro-grid" />
      <canvas ref={canvas} className="intro-canvas" />
      <div className="intro-stage">
        <div className="intro-logo-wrap" ref={logo}>
          <span className="intro-wave w1" />
          <span className="intro-wave w2" />
          <span className="intro-wave w3" />
          <div className="intro-logo">
            <img src="/brand/logo-mark.png" alt="" />
            <span className="intro-shine" />
          </div>
        </div>
        <div className="intro-word" aria-label="Loyalty360">
          {WORD.split('').map((ch, i) => (
            <span key={i} className="intro-letter" style={{ animationDelay: `${3.3 + i * 0.06}s` }}>{ch}</span>
          ))}
          <span className="intro-num">{String(count).padStart(3, '0')}</span>
        </div>
        <p className="intro-tag">Turn every visit into a reason to return</p>
      </div>
      <div className="intro-progress"><div /></div>
      <div className="intro-actions">
        <button className="btn ghost-light sm" onClick={finish}>
          Skip intro <SkipForward size={16} />
        </button>
      </div>
    </div>
  );
}
