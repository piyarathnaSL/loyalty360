import { SkipForward, Volume2, VolumeX } from 'lucide-react';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { canWebGL, lowPower } from '../fx/env.js';
import GLBoundary from '../fx/GLBoundary.jsx';
import { startIntroSound, unlockIntroSound } from '../fx/introSound.js';
import { setIntroHandoff, setIntroPlaying } from '../fx/introState.js';
import { createRings, drawRings, fitCanvas } from '../lib/goldRings.js';

const loadIntroScene = () => import('../fx/three/IntroScene.jsx');
const IntroScene = lazy(loadIntroScene);

const SEEN_KEY = 'l360_intro_seen';
const MUTED_KEY = 'l360_intro_muted';
// dispatch this on window to play the intro again (the Login page has a button for it)
export const REPLAY_INTRO_EVENT = 'l360:replay-intro';
const DURATION = 5600; // ms until the intro starts fading out
const FADE_MS = 900; // a plain exit: the overlay fades (styles.css .intro.leaving)
const GLIDE_MS = 800; // a 3D exit on login/signup: the vortex glides onto the hero (IntroScene GLIDE)...
const DISSOLVE_MS = 600; // ...then the dark backdrop dissolves over the login page
// For that handoff the login hero's 3D scene mounts this early, hidden behind the overlay, so its
// shaders are compiled and it's on screen the moment the backdrop dissolves (3D runs 6.7 s)
const PREMOUNT_MS = 5200;

// Can the 3D exit hand over to the login/signup hero? Only where the hero shows its vortex
// on the left (the same rule as Backdrop.jsx and fx/heroLayout.js).
const canGlide = (mode) =>
  mode === '3d' && /^\/(login|signup)?$/.test(window.location.pathname) && document.documentElement.clientWidth > 900;
const WORD = 'LOYALTY';
// Timeline (seconds)
const ASSEMBLED = 1.8; // scattered sparks have flown in and formed the 3D rings
const SHRINK_AT = 2.5; // rings start closing in around the logo
const SHRUNK = 3.1; // rings now form a halo around the logo
const GL_TIMEOUT = 3200; // ms to wait for the WebGL intro before using the 2D one
// The 3D version is a longer, filmed sequence; its overlay delays live in fx.css (.intro.cine)
const TIMING = {
  '2d': { duration: DURATION, wordAt: 3.3 },
  '3d': { duration: 6700, wordAt: 4.4 },
};

function alreadySeen() {
  try {
    return sessionStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

function savedMuted() {
  try {
    return localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

function saveMuted(m) {
  try {
    localStorage.setItem(MUTED_KEY, m ? '1' : '0');
  } catch {
    /* private mode */
  }
}

const willPlay = () => !alreadySeen() && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
// tell the page backgrounds right away, before they render, and start fetching the 3D scene
setIntroPlaying(willPlay());
if (willPlay() && canWebGL()) loadIntroScene().catch(() => {});

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const easeOut = (x) => 1 - Math.pow(1 - x, 3);
const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// A cinematic intro: a warp through gold streaks while thousands of sparks fly in and
// lock into the three gold bands of the logo (real 3D metal with bloom, fx/three/IntroScene.jsx),
// which then close in around the Loyalty360 mark with a flash (in 3D an obsidian-and-gold
// emblem inside the scene, depth-sorted with the orbits; in 2D the PNG with a gold sheen).
// The wordmark builds letter by letter while "360" counts up. Synthesized sound follows the
// same timeline (fx/introSound.js), with a remembered mute toggle. Shown once per browser
// session, or again on REPLAY_INTRO_EVENT. Without WebGL the same story plays on a 2D canvas.
export default function Intro() {
  const [stage, setStage] = useState(() => (willPlay() ? 'playing' : 'gone'));
  const [mode, setMode] = useState(() => (canWebGL() ? '3d' : '2d'));
  // the 3D version starts its clock on its first rendered frame; the 2D one at once
  const [running, setRunning] = useState(mode === '2d');
  const [count, setCount] = useState(0);
  // bumped on every replay: remounts the overlay so CSS animations and the 3D scene restart
  const [take, setTake] = useState(0);
  const [muted, setMuted] = useState(savedMuted);
  const mutedRef = useRef(muted);
  const sound = useRef(null);
  const canvas = useRef(null);
  const logo = useRef(null);

  const applyMuted = (m) => {
    mutedRef.current = m;
    setMuted(m);
    saveMuted(m);
    sound.current?.setMuted(m);
  };
  const toggleMuted = () => {
    if (mutedRef.current) unlockIntroSound(); // this click is the gesture that allows audio
    applyMuted(!mutedRef.current);
  };

  const finish = () => {
    try {
      sessionStorage.setItem(SEEN_KEY, '1');
    } catch {
      /* private mode */
    }
    setStage((s) => (s === 'playing' ? 'leaving' : s));
  };

  useEffect(() => {
    if (stage === 'playing') return undefined;
    // set before the login background mounts (setIntroPlaying), so it starts in the handed-off pose
    const glide = stage === 'leaving' && canGlide(mode);
    setIntroHandoff(glide);
    setIntroPlaying(false);
    if (stage !== 'leaving') return undefined;
    const t = setTimeout(() => setStage('gone'), glide ? GLIDE_MS + DISSOLVE_MS : FADE_MS);
    return () => clearTimeout(t);
  }, [stage, mode]);

  // replay on demand, from any page
  useEffect(() => {
    const replay = () => {
      try {
        sessionStorage.removeItem(SEEN_KEY);
      } catch {
        /* private mode */
      }
      // asking for a replay is a direct gesture: wake the audio now and play it in full
      unlockIntroSound();
      applyMuted(false);
      const next = canWebGL() ? '3d' : '2d';
      setIntroPlaying(true);
      setMode(next);
      setRunning(next === '2d');
      setCount(0);
      setTake((n) => n + 1);
      setStage('playing');
    };
    window.addEventListener(REPLAY_INTRO_EVENT, replay);
    return () => window.removeEventListener(REPLAY_INTRO_EVENT, replay);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const visible = stage !== 'gone';

  // no page scrollbars behind the overlay
  useEffect(() => {
    if (!visible) return undefined;
    document.documentElement.classList.add('intro-lock');
    return () => document.documentElement.classList.remove('intro-lock');
  }, [visible]);

  // sound starts with the intro's clock, and is cut when the overlay is gone
  useEffect(() => {
    if (!visible || !running) return undefined;
    const s = startIntroSound({ impactAt: mode === '3d' ? 4.2 : SHRUNK, muted: mutedRef.current });
    sound.current = s;
    return () => {
      s.stop();
      if (sound.current === s) sound.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, running, take]);

  // the exit whoosh as the overlay fades away
  useEffect(() => {
    if (stage === 'leaving') sound.current?.portal();
  }, [stage]);

  // the emblem leans towards the pointer (CSS vars on the logo box, no re-render)
  useEffect(() => {
    if (!visible) return undefined;
    const onMove = (e) => {
      const el = logo.current;
      if (!el) return;
      const px = e.clientX / window.innerWidth - 0.5;
      const py = e.clientY / window.innerHeight - 0.5;
      el.style.setProperty('--lx', `${(-py * 18).toFixed(2)}deg`);
      el.style.setProperty('--ly', `${(px * 24).toFixed(2)}deg`);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [visible, take]);

  // WebGL slow to start (big download, busy GPU): play the 2D version instead
  useEffect(() => {
    if (!visible || running) return undefined;
    const t = setTimeout(() => {
      setMode('2d');
      setRunning(true);
    }, GL_TIMEOUT);
    return () => clearTimeout(t);
  }, [visible, running, take]);

  // the clock: auto-finish and the 000 -> 360 counter
  const timing = TIMING[mode];
  useEffect(() => {
    if (!visible || !running) return undefined;
    const done = setTimeout(finish, timing.duration);
    // release the login hero early (see PREMOUNT_MS); the exit later confirms or drops the glide
    const premount = setTimeout(() => {
      if (!canGlide(mode)) return;
      setIntroHandoff(true);
      setIntroPlaying(false);
    }, PREMOUNT_MS);
    const start = performance.now();
    let raf;
    let lastCount = -1;
    const tick = (now) => {
      const t = (now - start) / 1000;
      const n = Math.round(360 * easeOut(clamp01((t - timing.wordAt) / 0.9)));
      if (n !== lastCount) {
        lastCount = n;
        setCount(n);
      }
      if (n < 360) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      clearTimeout(done);
      clearTimeout(premount);
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, running, take]);

  // 2D canvas version
  useEffect(() => {
    if (!visible || mode !== '2d') return undefined;
    const c = canvas.current;
    const ctx = c.getContext('2d');
    let size = fitCanvas(c, ctx);
    const onResize = () => (size = fitCanvas(c, ctx));
    window.addEventListener('resize', onResize);
    const model = createRings(window.innerWidth < 700 ? 420 : 750, 220);
    const start = performance.now();
    let raf;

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
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResize);
    };
  }, [visible, mode, take]);

  if (!visible) return null;

  const fallback2d = () => {
    setMode('2d');
    setRunning(true);
  };
  const leaving = stage === 'leaving';
  // on the login/signup hero the 3D exit glides the vortex onto the hero's own, then the dark
  // backdrop dissolves; elsewhere (or in 2D) the overlay simply fades
  const glide = leaving && canGlide(mode);

  return (
    <div
      key={take}
      className={`intro ${mode === '3d' ? 'cine' : ''} ${running ? 'run' : ''} ${leaving ? 'leaving' : ''} ${glide ? 'gliding' : ''}`}
      style={glide ? { transform: 'none', filter: 'none', transition: `opacity ${DISSOLVE_MS}ms ease ${GLIDE_MS - 50}ms` } : undefined}
      role="dialog"
      aria-label="Loyalty360 intro"
    >
      <div className="intro-glow" />
      <div className="intro-grid" />
      {mode === '3d' ? (
        <GLBoundary fallback={<FallbackTrigger onMount={fallback2d} />}>
          <Suspense fallback={null}>
            <IntroScene logoRef={logo} low={lowPower()} leaving={leaving} glide={glide} onStart={() => setRunning(true)} />
          </Suspense>
        </GLBoundary>
      ) : (
        <canvas ref={canvas} className="intro-canvas" />
      )}
      {/* frame-1 ignition flash, in step with the 3D singularity (fx.css) */}
      <div className="intro-ignite" />
      <div className="intro-bars"><span /><span /></div>
      <div className="intro-grain" />
      <div className="intro-stage">
        {/* the box tells the 3D scene where to centre the rings and its emblem (BrandEmblem3D,
            depth-sorted with the dust and coins); the HTML emblem is only for the 2D version */}
        <div className="intro-logo-wrap" ref={logo}>
          <span className="intro-streak" />
          <span className="intro-wave w1" />
          <span className="intro-wave w2" />
          <span className="intro-wave w3" />
          {mode === '2d' && (
            <>
              <span className="intro-backlight" />
              <div className="intro-logo-tilt">
                <div className="intro-logo">
                  <img src="/brand/logo-mark.png" alt="" />
                  <span className="intro-gloss" />
                  <span className="intro-shine" />
                  <span className="intro-sheen" />
                </div>
              </div>
            </>
          )}
        </div>
        <div className="intro-word" aria-label="Loyalty360">
          {WORD.split('').map((ch, i) => (
            <span key={i} className="intro-letter" style={{ animationDelay: `${timing.wordAt + i * 0.06}s, ${timing.wordAt + 0.8 + i * 0.05}s` }}>{ch}</span>
          ))}
          <span className="intro-num">{String(count).padStart(3, '0')}</span>
        </div>
        <p className="intro-tag">Turn every visit into a reason to return</p>
      </div>
      <div className="intro-progress"><div /></div>
      <div className="intro-actions">
        <button
          className="btn ghost-light sm intro-mute"
          onClick={toggleMuted}
          aria-pressed={muted}
          aria-label={muted ? 'Unmute intro sound' : 'Mute intro sound'}
          title={muted ? 'Sound off' : 'Sound on'}
        >
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
        <button className="btn ghost-light sm" onClick={finish}>
          Skip intro <SkipForward size={16} />
        </button>
      </div>
    </div>
  );
}

function FallbackTrigger({ onMount }) {
  useEffect(() => {
    onMount();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
