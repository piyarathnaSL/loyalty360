import { useEffect, useMemo, useRef, useState } from 'react';
import { fmt } from '../utils.js';

const PAD = { left: 46, right: 12, top: 26, bottom: 26 };
const HEIGHT = 300;
const dayLabel = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

// Custom points-flow chart: earned points rise above the line in gold, spent points
// hang below in silver. Sparks float up from earnings and drip down from spending,
// a glowing net-balance line draws across, and hovering a day spotlights it.
export default function PointsFlow({ chart }) {
  const wrap = useRef(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState(null);

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);

  const g = useMemo(() => {
    if (!width) return null;
    const n = chart.length;
    const maxIn = Math.max(1, ...chart.map((d) => d.issued));
    const maxOut = Math.max(1, ...chart.map((d) => d.redeemed));
    const innerW = width - PAD.left - PAD.right;
    const innerH = HEIGHT - PAD.top - PAD.bottom;
    // zero line placed so earned and spent share the height by their size
    const upH = innerH * (maxIn / (maxIn + maxOut)) * 0.92 + innerH * 0.04;
    const zero = PAD.top + upH;
    const downH = innerH - upH;
    const step = innerW / n;
    const barW = Math.max(2, Math.min(18, step * 0.62));
    const bars = chart.map((d, i) => {
      const x = PAD.left + i * step + (step - barW) / 2;
      const hIn = (d.issued / maxIn) * (upH - 6);
      const hOut = (d.redeemed / maxOut) * (downH - 6);
      return { ...d, i, x, cx: x + barW / 2, hIn, hOut };
    });
    // cumulative net balance line
    let run = 0;
    const net = chart.map((d) => (run += d.issued - d.redeemed));
    const nMin = Math.min(0, ...net);
    const nMax = Math.max(1, ...net);
    const ny = (v) => PAD.top + 4 + (1 - (v - nMin) / (nMax - nMin)) * (innerH * 0.55);
    const pts = bars.map((b, i) => [b.cx, ny(net[i])]);
    let line = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const mx = (x0 + x1) / 2;
      line += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`;
    }
    const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(innerW / 70))));
    return { bars, zero, upH, downH, barW, step, line, net, maxIn, maxOut, labelEvery };
  }, [chart, width]);

  const onMove = (e) => {
    if (!g) return;
    const r = wrap.current.getBoundingClientRect();
    const i = Math.floor((e.clientX - r.left - PAD.left) / g.step);
    setHover(i >= 0 && i < g.bars.length ? i : null);
  };

  const hb = g && hover != null ? g.bars[hover] : null;

  return (
    <div className="flow" ref={wrap} onMouseMove={onMove} onMouseLeave={() => setHover(null)} style={{ height: HEIGHT }}>
      {g && (
        <>
          <svg width={width} height={HEIGHT} className="flow-svg" key={`${width}-${chart.length}`}>
            <defs>
              <linearGradient id="fIn" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#fff3c4" />
                <stop offset="0.35" stopColor="#facc15" />
                <stop offset="1" stopColor="#a16207" />
              </linearGradient>
              <linearGradient id="fOut" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#3f3f46" />
                <stop offset="1" stopColor="#f4f4f5" />
              </linearGradient>
              <linearGradient id="fBeam" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#facc15" stopOpacity="0" />
                <stop offset="0.5" stopColor="#facc15" stopOpacity="0.16" />
                <stop offset="1" stopColor="#facc15" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="fNet" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#fde68a" stopOpacity="0.2" />
                <stop offset="1" stopColor="#fde68a" />
              </linearGradient>
              <filter id="fGlow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="4" result="b" />
                <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
              </filter>
            </defs>

            {/* guides */}
            {[0.5, 1].map((k) => (
              <g key={k} className="flow-guide">
                <line x1={PAD.left} x2={width - PAD.right} y1={g.zero - (g.upH - 6) * k} y2={g.zero - (g.upH - 6) * k} />
                <text x={PAD.left - 8} y={g.zero - (g.upH - 6) * k + 4}>{fmt(Math.round(g.maxIn * k))}</text>
                <line x1={PAD.left} x2={width - PAD.right} y1={g.zero + (g.downH - 6) * k} y2={g.zero + (g.downH - 6) * k} />
                <text x={PAD.left - 8} y={g.zero + (g.downH - 6) * k + 4}>{fmt(Math.round(g.maxOut * k))}</text>
              </g>
            ))}

            {hb && <rect x={hb.cx - g.step / 2} y={PAD.top - 10} width={g.step} height={HEIGHT - PAD.top - PAD.bottom + 20} fill="url(#fBeam)" rx={6} />}

            {/* bars */}
            <g className={hover != null ? 'flow-bars dim' : 'flow-bars'}>
              {g.bars.map((b) => (
                <g key={b.date} className={hover === b.i ? 'on' : ''}>
                  {b.hIn > 0 && (
                    <rect className="bar-in" x={b.x} y={g.zero - b.hIn} width={g.barW} height={b.hIn} rx={Math.min(4, g.barW / 2)}
                      fill="url(#fIn)" style={{ animationDelay: `${b.i * 0.02}s` }} filter={hover === b.i ? 'url(#fGlow)' : undefined} />
                  )}
                  {b.hOut > 0 && (
                    <rect className="bar-out" x={b.x} y={g.zero} width={g.barW} height={b.hOut} rx={Math.min(4, g.barW / 2)}
                      fill="url(#fOut)" style={{ animationDelay: `${b.i * 0.02}s` }} />
                  )}
                </g>
              ))}
            </g>

            {/* zero line */}
            <line className="flow-zero" x1={PAD.left} x2={width - PAD.right} y1={g.zero} y2={g.zero} />

            {/* net balance line */}
            <path d={g.line} className="flow-net-glow" />
            <path d={g.line} className="flow-net" pathLength="1" />

            {/* x labels */}
            {g.bars.map((b) => (b.i % g.labelEvery === 0 || b.i === g.bars.length - 1) && (
              <text key={`l${b.i}`} className={`flow-x ${hover === b.i ? 'on' : ''}`} x={b.cx} y={HEIGHT - 6}>{dayLabel(b.date)}</text>
            ))}
            {hb && <text className="flow-x on" x={hb.cx} y={HEIGHT - 6}>{dayLabel(hb.date)}</text>}
          </svg>

          {/* light travelling along the net line */}
          <span className="flow-comet" style={{ offsetPath: `path('${g.line}')` }} />

          {/* sparks */}
          <div className="flow-sparks" aria-hidden="true">
            {g.bars.map((b) => (
              <span key={`s${b.i}`}>
                {b.hIn > 0 && <i className="spark-up" style={{ left: b.cx, top: g.zero - b.hIn, animationDelay: `${(b.i * 0.37) % 3}s`, animationDuration: `${2.2 + (b.i % 5) * 0.35}s` }} />}
                {b.hOut > 0 && <i className="spark-down" style={{ left: b.cx, top: g.zero + b.hOut, animationDelay: `${(b.i * 0.53) % 3}s`, animationDuration: `${2.4 + (b.i % 4) * 0.4}s` }} />}
              </span>
            ))}
          </div>

          {hb && (
            <div className="flow-tip" style={{ left: Math.min(Math.max(hb.cx, 90), width - 90), top: Math.max(8, g.zero - hb.hIn - 92) }}>
              <div className="flow-tip-date">{new Date(hb.date).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}</div>
              <div className="row between"><span className="muted">Earned</span><b className="text-gold">+{fmt(hb.issued)}</b></div>
              <div className="row between"><span className="muted">Spent</span><b>-{fmt(hb.redeemed)}</b></div>
              <div className="row between flow-tip-net"><span className="muted">Net</span><b className={hb.issued - hb.redeemed >= 0 ? 'pos' : 'neg'}>{hb.issued - hb.redeemed >= 0 ? '+' : ''}{fmt(hb.issued - hb.redeemed)}</b></div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// Ring gauge for the share of earned points that were spent
export function FlowGauge({ pct }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div className="gauge">
      <svg width="64" height="64" viewBox="0 0 64 64">
        <defs>
          <linearGradient id="gaugeG" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fde68a" />
            <stop offset="1" stopColor="#ca8a04" />
          </linearGradient>
        </defs>
        <circle cx="32" cy="32" r={r} className="gauge-track" />
        <circle cx="32" cy="32" r={r} className="gauge-fill" stroke="url(#gaugeG)" strokeDasharray={c}
          style={{ '--dash': c, '--to': c * (1 - Math.min(100, pct) / 100) }} />
      </svg>
      <div className="gauge-label"><b>{pct}%</b><span>spent</span></div>
    </div>
  );
}
