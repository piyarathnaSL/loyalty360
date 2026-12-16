import { lazy, Suspense, useEffect, useState } from 'react';
import { canWebGL, lowPower } from '../fx/env.js';
import GLBoundary from '../fx/GLBoundary.jsx';
import { useIntroPlaying } from '../fx/introState.js';
import AmbientBackground from './AmbientBackground.jsx';

const loadStage = () => import('../fx/three/SpatialStage.jsx');
const SpatialStage = lazy(loadStage);

// Background inside the business app and the super-admin console: one persistent 3D stage
// whose formation and camera morph per sidebar section (fx/three/SpatialStage.jsx, routes in
// fx/spatial.js). It stays mounted across /app and /admin pages, so moving between them never
// restarts it. Without WebGL
// (or if the scene fails) the 2D gold constellation is used instead.
export default function SpatialBackground({ scene }) {
  const [gl] = useState(canWebGL);
  const intro = useIntroPlaying();
  useEffect(() => {
    if (gl) loadStage().catch(() => {});
  }, [gl]);
  // lighter glass on devices that can't afford backdrop blur over a live 3D scene (fx.css)
  useEffect(() => {
    const low = lowPower();
    document.documentElement.classList.toggle('low-power', low);
    return () => document.documentElement.classList.remove('low-power');
  }, []);

  if (!gl) return <AmbientBackground />;
  return (
    <div className="bg-layer ambient spatial" data-scene={scene} aria-hidden="true">
      <div className="aurora a1" />
      <div className="aurora a2" />
      <div className="bg-grid" />
      <GLBoundary fallback={<AmbientBackground />}>
        {/* held back while the intro plays, so only one WebGL scene renders at a time */}
        {!intro && (
          <Suspense fallback={null}>
            <div className="spatial-gl">
              <SpatialStage scene={scene} />
            </div>
          </Suspense>
        )}
      </GLBoundary>
      <div className="hero-vignette" />
    </div>
  );
}
