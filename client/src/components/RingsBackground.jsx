import { useEffect, useRef } from 'react';
import { createRings, drawRings, fitCanvas } from '../lib/goldRings.js';

// Background for the login, signup and customer pages: the gold gyroscope rings
// turning slowly and leaning towards the mouse. `side` puts them behind the left
// half of the login screen; otherwise they sit in the centre, dimmed.
export default function RingsBackground({ side = false }) {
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
      const wide = side && w > 900;
      ctx.clearRect(0, 0, w, h);
      drawRings(ctx, w, h, model, {
        cx: wide ? w * 0.3 : w / 2,
        cy: wide ? h * 0.37 : h / 2,
        R: Math.min(wide ? w * 0.17 : w * 0.34, wide ? h * 0.24 : h * 0.3, 300),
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

  return (
    <div className="bg-layer rings-bg" aria-hidden="true">
      <div className="aurora a1" />
      <div className="aurora a2" />
      <div className="bg-grid" />
      <canvas ref={canvas} />
    </div>
  );
}
