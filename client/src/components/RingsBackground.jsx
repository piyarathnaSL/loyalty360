import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { canWebGL } from '../fx/env.js';
import GLBoundary from '../fx/GLBoundary.jsx';
import { heroLayout } from '../fx/heroLayout.js';
import { introHandoff, useIntroPlaying } from '../fx/introState.js';
import { createRings, drawRings, fitCanvas } from '../lib/goldRings.js';

const loadHeroScene = () => import('../fx/three/HeroScene.jsx');
const HeroScene = lazy(loadHeroScene);

// Background for the login, signup and customer pages: the gold gyroscope rings
// turning slowly and leaning towards the mouse. `side` puts them behind the left
// half of the login screen; otherwise they sit in the centre, dimmed.
// With WebGL the rings are real 3D metal (fx/three/HeroScene.jsx); without it, the 2D canvas below.
export default function RingsBackground({ side = false }) {
  const [gl] = useState(canWebGL);
  const intro = useIntroPlaying();
  const flat = <RingsCanvas side={side} />;
  // fetch the scene while the intro plays, so it is ready the moment the intro ends
  useEffect(() => {
    if (gl) loadHeroScene().catch(() => {});
  }, [gl]);

  return (
    <div className="bg-layer rings-bg" aria-hidden="true">
      <div className="aurora a1" />
      <div className="aurora a2" />
      <div className="bg-grid" />
      {gl ? (
        <GLBoundary fallback={flat}>
          {/* held back while the intro plays, so only one WebGL scene renders at a time; for a
              handoff the intro releases it early and it mounts hidden under the overlay */}
          {!intro && (
            <Suspense fallback={null}>
              <HeroLayer side={side} />
            </Suspense>
          )}
        </GLBoundary>
      ) : flat}
      <div className="hero-vignette" />
    </div>
  );
}

// The WebGL layer. When the intro hands its vortex over (fx/introState.js), it appears in place
// instead of fading in; that is decided once, when it mounts.
function HeroLayer({ side }) {
  const [handoff] = useState(introHandoff);
  return (
    <div className={`hero-gl ${side ? '' : 'dim'} ${handoff ? 'handoff' : ''}`}>
      <HeroScene side={side} handoff={handoff} />
    </div>
  );
}

function RingsCanvas({ side }) {
  const canvas = useRef(null);

  useEffect(() => {
    const c = canvas.current;
    const ctx = c.getContext('2d');
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const model = createRings(window.innerWidth < 700 ? 380 : 650);
    const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
    let size = fitCanvas(c, ctx);
    let raf = 0;
    const t0 = performance.now();

    const frame = (now) => {
      const { w, h } = size;
      const t = reduce ? 4 : (now - t0) / 1000;
      mouse.x += (mouse.tx - mouse.x) * 0.05;
      mouse.y += (mouse.ty - mouse.y) * 0.05;
      const { wide, cx, cy, R } = heroLayout(w, h, side);
      ctx.clearRect(0, 0, w, h);
      drawRings(ctx, w, h, model, {
        cx,
        cy,
        R,
        t,
        tiltX: mouse.y * 0.25,
        tiltY: mouse.x * 0.35,
        alpha: wide ? 1 : 0.55,
      });
      if (!reduce) raf = requestAnimationFrame(frame);
    };

    const onMove = (e) => {
      mouse.tx = e.clientX / window.innerWidth - 0.5;
      mouse.ty = e.clientY / window.innerHeight - 0.5;
    };
    const onResize = () => {
      size = fitCanvas(c, ctx);
      if (reduce) frame(0);
    };
    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !reduce) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [side]);

  return <canvas ref={canvas} />;
}
