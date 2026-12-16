import { Canvas, useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { dprRange, lowPower, reducedMotion } from '../env.js';
import { heroLayout } from '../heroLayout.js';
import {
  BrandEmblem3D, Coins, emblemBuilt, Gyroscope, HERO_CAM, HERO_LIGHTS, lastPointer, sceneTime, Starfield,
  StudioEnvironment, useShaderWarmup, VORTEX_SCALE,
} from './parts.jsx';

// WebGL background for login, signup and the customer pages: the logo's three orbits as a
// vortex of gold stardust and mini coins. They tumble in, then level out into halos around the
// 3D brand emblem (login/signup layout), keeping clear of it while they lean towards the
// pointer, with a light that follows the cursor, drifting logo coins and depth parallax while
// the page scrolls.
// The camera, lights, clock, pointer and (seeded) particles are shared with the intro
// (parts.jsx), which glides its own vortex onto this exact pose before handing over.
const FOV = HERO_CAM.fov;
const CAM_Z = HERO_CAM.z;
const { key: KEY, fill: FILL, cursor: CURSOR } = HERO_LIGHTS;

// `handoff`: the intro has just glided its vortex onto this spot, so start already assembled
// (in its final pose) instead of flying in
function Scene({ side, low, still, handoff }) {
  const { size, camera } = useThree();
  const content = useRef();
  const gyro = useRef();
  const emblem = useRef();
  const key = useRef();
  const pointer = useRef({ x: lastPointer.x, y: lastPointer.y, tx: lastPointer.x, ty: lastPointer.y });
  const state = useRef({
    assemble: 0, band0: 0, band1: 0, band2: 0, spin: 0, spinIn: 1.8, dustAlpha: 1, dustSize: 38, boost: 0,
    flat: 0, emblem: 0, emblemSpin: 0, emblemGlow: 0, tiltX: 0, tiltY: 0,
  });
  // on a handoff this mounts ~1.5 s before the intro ends, hidden under it (Intro.jsx
  // PREMOUNT_MS): compile in the background and show the vortex once ready, so neither the
  // intro nor the reveal stalls on this scene's shaders
  const warm = useShaderWarmup({ timeout: 1.2, when: () => !side || emblemBuilt(emblem.current) });

  useEffect(() => {
    const s = state.current;
    const t = gsap.timeline();
    if (still || handoff) {
      Object.assign(s, { assemble: 1, band0: 1, band1: 1, band2: 1, spinIn: 0, flat: side ? 1 : 0, emblem: 1 });
    } else {
      t.to(s, { assemble: 1, duration: 1.8, ease: 'power3.inOut' }, 0)
        .to(s, { spinIn: 0, duration: 2.2, ease: 'power2.out' }, 0)
        .to(s, { band0: 1, duration: 1, ease: 'back.out(1.6)' }, 0.7)
        .to(s, { band1: 1, duration: 1, ease: 'back.out(1.6)' }, 0.85)
        .to(s, { band2: 1, duration: 1, ease: 'back.out(1.6)' }, 1.0)
        // the orbits level out into halos around the emblem (login/signup only; the dimmed
        // customer-page background keeps its full tumble)...
        .to(s, { flat: side ? 1 : 0, duration: 1.4, ease: 'power3.inOut' }, 0.2)
        // ...then the emblem spins in, glowing, and cools into gold
        .set(s, { emblemSpin: -3.49, emblemGlow: 0.9 }, 1.2)
        .to(s, { emblem: 1, emblemSpin: 0, duration: 1.2, ease: 'expo.out' }, 1.2)
        .to(s, { emblemGlow: 0, duration: 1.4, ease: 'power2.out' }, 1.8);
    }
    return () => t.kill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [still, side]);

  useFrame((st, dt) => {
    if (content.current) content.current.visible = !handoff || warm.current.done;
    const p = pointer.current;
    const s = state.current;
    const k = Math.min(1, dt * 3);
    p.tx = lastPointer.x;
    p.ty = lastPointer.y;
    p.x += (p.tx - p.x) * k;
    p.y += (p.ty - p.y) * k;

    const { width: w, height: h } = size;
    const { wide, cx, cy, R: Rpx } = heroLayout(w, h, side);
    const perPx = (2 * CAM_Z * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / h;

    // pointer near the rings spins them up a little
    const dx = (p.tx + 0.5) * w - cx;
    const dy = (p.ty + 0.5) * h - cy;
    const near = Math.hypot(dx, dy) < Rpx * 1.3 ? 1 : 0;
    s.boost += (near - s.boost) * Math.min(1, dt * 2);
    s.spin = s.spinIn + s.boost * 0.9;

    const scroll = window.scrollY || 0;
    const x = (cx - w / 2) * perPx;
    const y = -(cy - h / 2) * perPx + scroll * perPx * 0.35;
    const g = gyro.current;
    if (g) {
      const t = still ? 4 : sceneTime();
      g.position.set(x, y, 0);
      g.scale.setScalar(Rpx * perPx * VORTEX_SCALE);
      // tumbling while it assembles; once level, a gentle sway and a small pointer lean
      // (limits checked: the innermost dust and coins stay outside the emblem's face)
      const tumble = 1 - s.flat;
      g.rotation.set(
        (0.32 + p.y * 0.5 + scroll * 0.0008) * tumble + (Math.sin(t * 0.5) * 0.05 + p.y * 0.12) * s.flat,
        (t * 0.25 + p.x * 0.7) * tumble + (Math.sin(t * 0.37) * 0.08 + p.x * 0.15) * s.flat,
        p.x * -0.12,
      );
    }
    // the emblem at the exact centre of the orbits, same scale, leaning with the pointer
    s.tiltX = p.y * 0.35;
    s.tiltY = p.x * 0.5;
    if (emblem.current) {
      // only beside the form; on narrow screens the vortex sits behind the login card
      emblem.current.visible = wide;
      emblem.current.position.set(x, y, 0);
      emblem.current.scale.setScalar(Rpx * perPx * VORTEX_SCALE);
    }
    // the key light follows the cursor across the metal
    if (key.current) key.current.position.set(p.x * CURSOR.follow[0], p.y * CURSOR.follow[1], CURSOR.z);
    camera.position.set(p.x * 0.6, -p.y * 0.4, CAM_Z);
    camera.lookAt(0, -scroll * perPx * 0.08, 0);
  });

  return (
    <>
      <StudioEnvironment defer={handoff} />
      <ambientLight intensity={0.12} />
      <directionalLight position={KEY.position} intensity={KEY.intensity} color={KEY.color} />
      <directionalLight position={FILL.position} intensity={FILL.intensity} color={FILL.color} />
      <pointLight ref={key} intensity={CURSOR.intensity} distance={CURSOR.distance} color={CURSOR.color} />
      <group ref={content}>
        <Starfield count={low ? 220 : 520} />
        {/* same dust count as the intro: the seeded streams match it mote for mote */}
        <Gyroscope ref={gyro} state={state} dust={low ? 700 : 2000} coins={low ? 6 : 8} scatter={3.6} />
        {side && <BrandEmblem3D ref={emblem} state={state} />}
        <Coins count={low ? 5 : 11} pointer={pointer} />
      </group>
    </>
  );
}

export default function HeroScene({ side, handoff = false }) {
  const low = lowPower();
  return (
    <Canvas
      dpr={dprRange()}
      camera={{ fov: FOV, position: [0, 0, CAM_Z], near: 0.1, far: 60 }}
      gl={{ antialias: !low, alpha: true, powerPreference: 'high-performance' }}
      frameloop={reducedMotion() ? 'demand' : 'always'}
    >
      <Scene side={side} low={low} still={reducedMotion()} handoff={handoff} />
    </Canvas>
  );
}
