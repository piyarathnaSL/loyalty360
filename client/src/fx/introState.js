import { useEffect, useState } from 'react';

// Whether the full-screen intro still wants the page's heavy scenes held back, so the GPU
// renders one WebGL scene at a time. It's cleared as the intro ends, or earlier (from 5.2 s)
// when the intro will hand its vortex to the login hero: that scene then mounts silently
// behind the overlay and has its shaders compiled before it's revealed.
let playing = false;
const subs = new Set();

export function setIntroPlaying(v) {
  if (playing === v) return;
  playing = v;
  subs.forEach((fn) => fn(v));
}

// Set when the intro ends by gliding its vortex onto the login hero's spot: the login
// background (fx/three/HeroScene.jsx) then starts already assembled there, so the two
// line up and the intro's backdrop can simply dissolve over it.
let handoff = false;
export const setIntroHandoff = (v) => {
  handoff = v;
};
export const introHandoff = () => handoff;

export function useIntroPlaying() {
  const [v, setV] = useState(playing);
  useEffect(() => {
    setV(playing);
    subs.add(setV);
    return () => subs.delete(setV);
  }, []);
  return v;
}
