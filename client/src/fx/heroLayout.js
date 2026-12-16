// Where the login/signup vortex sits on screen. Shared by the WebGL scene (fx/three/HeroScene.jsx)
// and its 2D fallback (components/RingsBackground.jsx), so both always agree.
// `side` puts it behind the left half of a wide screen; otherwise it is centred.
export function heroLayout(w, h, side) {
  const wide = side && w > 900;
  return {
    wide,
    cx: wide ? w * 0.3 : w / 2,
    cy: wide ? h * 0.37 : h / 2,
    R: Math.min(wide ? w * 0.17 : w * 0.34, wide ? h * 0.24 : h * 0.3, 300),
  };
}
