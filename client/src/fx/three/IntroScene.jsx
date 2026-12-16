import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, ChromaticAberration, EffectComposer, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import gsap from 'gsap';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { dprRange } from '../env.js';
import { heroLayout } from '../heroLayout.js';
import {
  BrandEmblem3D, emblemBuilt, Gyroscope, HERO_CAM, HERO_LIGHTS, lastPointer, sceneTime, Starfield, StudioEnvironment,
  useShaderWarmup, VORTEX_SCALE,
} from './parts.jsx';

// The cinematic intro, shot like a film. Timed with the HTML overlay in Intro.jsx
// (fx.css `.intro.cine` delays). Seconds:
//  0.0  singularity ignition, on the very first frame: a white-gold burst, an anamorphic lens
//       flare and a shockwave ring in deep obsidian space, while the camera is already
//       thrusting forward through the gold warp streaks and the sparks spiral in like a vortex
//  1.4  forging: the mini coins on the logo's three orbits appear red-hot and cool into polished gold
//       while the camera sweeps around them
//  3.3  the orbits level out into halos, then the camera settles in front and the rings close
//       in on the logo box (Intro.jsx), hugging the emblem without crossing its face
//  3.95 the 3D brand emblem (obsidian dial, gold bezel, gold relief mark) spins in at their
//       exact centre, with the liquid-gold streams and coins circling its perimeter
//  4.2  impact: flash, flare, shake, two shockwaves and a burst of embers, then a soft golden
//       aura behind the emblem while the wordmark builds (no rays before this)
// On exit (`leaving` with `glide`) the vortex glides onto the login hero's spot (see below).
// Frame 1 is drawn at once: only light shaders render at first (warp, sparks, dust), while the
// heavy metal (coins, emblem) compiles in the background and is shown when ready, long before
// it's needed (coins at 1.4 s, emblem at 3.95 s).
const FOV = 38;
const IMPACT = 4.2;
const REF_Z = 7.2; // camera distance where the rings sit around the HTML logo
const START_Z = 20; // the camera starts far out and is already rushing in on frame 1
const GLIDE = 0.8; // seconds for the exit glide; Intro.jsx dissolves the backdrop after it (GLIDE_MS)

// ---------- textures drawn on a canvas (nothing to download) ----------
// each canvas is drawn once and reused, so a replay doesn't redraw them
const canvases = new Map();
function canvasTexture(name, draw, w = 256, h = w) {
  let c = canvases.get(name);
  if (!c) {
    c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    canvases.set(name, c);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const glowTex = () =>
  canvasTexture('glow', (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(255,248,225,1)');
    g.addColorStop(0.18, 'rgba(255,214,102,0.7)');
    g.addColorStop(0.45, 'rgba(234,150,8,0.18)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  });
const ringTex = () =>
  canvasTexture('ring', (ctx, s) => {
    const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.36, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.55, 'rgba(255,236,170,0.95)');
    g.addColorStop(0.7, 'rgba(234,179,8,0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }, 512);
// god-rays as a soft golden aura: a smooth radial glow with a few wide, blurred spokes
const raysTex = () =>
  canvasTexture('rays', (ctx, s) => {
    const c = s / 2;
    const aura = ctx.createRadialGradient(c, c, 0, c, c, c);
    aura.addColorStop(0, 'rgba(255,228,160,0.55)');
    aura.addColorStop(0.35, 'rgba(234,179,8,0.16)');
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.fillRect(0, 0, s, s);
    ctx.filter = 'blur(10px)';
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
      const w = 0.06 + Math.random() * 0.05;
      const len = c * (0.55 + Math.random() * 0.35);
      const g = ctx.createRadialGradient(c, c, 0, c, c, len);
      g.addColorStop(0, 'rgba(255,230,150,0.35)');
      g.addColorStop(1, 'rgba(234,179,8,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.lineTo(c + Math.cos(a - w) * len, c + Math.sin(a - w) * len);
      ctx.lineTo(c + Math.cos(a + w) * len, c + Math.sin(a + w) * len);
      ctx.closePath();
      ctx.fill();
    }
    ctx.filter = 'none';
  }, 512);
// anamorphic lens flare: a long, thin horizontal streak with a hot core
const flareTex = () => canvasTexture('flare', drawFlare, 1024, 64);
function drawFlare(ctx) {
  const along = ctx.createLinearGradient(0, 0, 1024, 0);
  along.addColorStop(0, 'rgba(234,150,8,0)');
  along.addColorStop(0.3, 'rgba(250,190,70,0.35)');
  along.addColorStop(0.5, 'rgba(255,250,235,1)');
  along.addColorStop(0.7, 'rgba(250,190,70,0.35)');
  along.addColorStop(1, 'rgba(234,150,8,0)');
  ctx.fillStyle = along;
  ctx.fillRect(0, 0, 1024, 64);
  // fade across the streak's thickness
  ctx.globalCompositeOperation = 'destination-in';
  const across = ctx.createLinearGradient(0, 0, 0, 64);
  across.addColorStop(0, 'rgba(0,0,0,0)');
  across.addColorStop(0.42, 'rgba(0,0,0,0.6)');
  across.addColorStop(0.5, 'rgba(0,0,0,1)');
  across.addColorStop(0.58, 'rgba(0,0,0,0.6)');
  across.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = across;
  ctx.fillRect(0, 0, 1024, 64);
}

// ---------- warp streaks ----------
const warpVertex = /* glsl */ `
  uniform float uTravel;
  uniform float uSpeed;
  uniform float uAlpha;
  attribute float aEnd;
  varying float vA;
  void main() {
    vec3 p = position;
    p.z = mod(p.z + uTravel, 46.0) - 36.0;
    p.z -= aEnd * (0.04 + uSpeed * 5.5);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    vA = uAlpha * (1.0 - aEnd) * smoothstep(-36.0, -20.0, p.z);
  }
`;
const warpFragment = /* glsl */ `
  varying float vA;
  void main() { gl_FragColor = vec4(1.0, 0.86, 0.5, vA); }
`;

function Warp({ s, count }) {
  const { geo, mat } = useMemo(() => {
    const pos = new Float32Array(count * 6);
    const end = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.4 + Math.random() * 8;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r * 0.7;
      const z = Math.random() * 46;
      pos.set([x, y, z, x, y, z], i * 6);
      end.set([0, 1], i * 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aEnd', new THREE.BufferAttribute(end, 1));
    const m = new THREE.ShaderMaterial({
      vertexShader: warpVertex,
      fragmentShader: warpFragment,
      uniforms: { uTravel: { value: 0 }, uSpeed: { value: 0 }, uAlpha: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geo: g, mat: m };
  }, [count]);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  useFrame((_, dt) => {
    const st = s.current;
    mat.uniforms.uTravel.value += dt * (1 + st.warp * 46);
    mat.uniforms.uSpeed.value = st.warp;
    mat.uniforms.uAlpha.value = Math.min(1, st.warp * 1.4);
  });
  return <lineSegments geometry={geo} material={mat} frustumCulled={false} />;
}

// ---------- ember burst at impact ----------
const emberVertex = /* glsl */ `
  uniform float uT;
  uniform float uSize;
  attribute vec3 aDir;
  attribute float aSeed;
  varying float vA;
  void main() {
    float t = max(uT, 0.0);
    float speed = 1.2 + aSeed * 3.2;
    vec3 p = aDir * speed * (1.0 - exp(-t * 2.6));
    p.y += t * t * 0.18 * (0.5 + aSeed);           // embers rise as they cool
    p.x += sin(t * 2.0 + aSeed * 30.0) * 0.08 * t;  // and flutter
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float life = clamp(1.0 - t / (2.2 + aSeed * 2.0), 0.0, 1.0);
    gl_PointSize = uSize * (0.4 + aSeed) * (0.4 + 0.6 * life) / -mv.z;
    vA = uT < 0.0 ? 0.0 : life * (0.6 + 0.4 * sin(t * 9.0 + aSeed * 40.0));
  }
`;
const emberFragment = /* glsl */ `
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(mix(vec3(1.0, 0.55, 0.15), vec3(1.0, 0.92, 0.6), a), a * a * vA);
  }
`;
function Embers({ s, count, holder }) {
  const { geo, mat } = useMemo(() => {
    const dir = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const z = (Math.random() - 0.5) * 0.6;
      dir.set([Math.cos(a), Math.sin(a) * 0.85, z], i * 3);
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    g.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({
      vertexShader: emberVertex,
      fragmentShader: emberFragment,
      uniforms: { uT: { value: -1 }, uSize: { value: 60 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geo: g, mat: m };
  }, [count]);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  useFrame((st) => {
    mat.uniforms.uT.value = s.current.clock - IMPACT;
    mat.uniforms.uSize.value = 60 * st.viewport.dpr;
  });
  return <points ref={holder} geometry={geo} material={mat} frustumCulled={false} />;
}

// the intro's lights, and the login hero's they ease into on exit (key and colour stay the same)
const KEY_POS = new THREE.Vector3(3, 4, 5);
const RIM_POS = new THREE.Vector3(-2, 3, -6);
const RIM_COLOR = new THREE.Color('#ffb547');
const SWEEP_COLOR = new THREE.Color('#fff3c4');
const HERO_KEY = new THREE.Vector3(...HERO_LIGHTS.key.position);
const HERO_FILL = new THREE.Vector3(...HERO_LIGHTS.fill.position);
const HERO_FILL_COLOR = new THREE.Color(HERO_LIGHTS.fill.color);
const HERO_CURSOR_COLOR = new THREE.Color(HERO_LIGHTS.cursor.color);

function Show({ logoRef, low, leaving, glide, onStart }) {
  const { camera, gl, size } = useThree();
  const gyro = useRef();
  const emblem = useRef();
  const keyLight = useRef();
  const pointer = useRef({ x: lastPointer.x, y: lastPointer.y });
  const spark = useRef();
  const flares = useRef([]);
  const openWave = useRef();
  const waves = useRef([]);
  const rays = useRef();
  const embers = useRef();
  const sweep = useRef();
  const rim = useRef();
  const bloom = useRef();
  const chroma = useRef();
  const started = useRef(false);
  // coins and emblem stay hidden until their shaders are compiled (the coins pop in at 1.4 s)
  const warm = useShaderWarmup({ postFx: !low, timeout: 1.3, when: () => emblemBuilt(emblem.current) });
  const shown = useRef(false);
  // everything the GSAP timeline animates. The opening values are already "on" (ignite,
  // warp, flare) so frame 1 is the ignition itself, with no dead pause before it.
  const s = useRef({
    clock: 0, ignite: 1, assemble: 0, swirl: 7, band0: 0, band1: 0, band2: 0, heat: 0, spin: 2.6, warp: 1,
    camA: -1.0, camE: 0.28, camZ: START_Z, shrink: 0, flash: 0, shake: 0.6, wave: 0, rays: 0, sweepX: -7, dustAlpha: 1, dustSize: 38,
    flare: 1, burst: 0, flat: 0, emblem: 0, emblemSpin: 0, emblemGlow: 0, tiltX: 0, tiltY: 0, exit: 0, fov: FOV,
  });
  const tex = useMemo(() => ({ glow: glowTex(), ring: ringTex(), rays: raysTex(), flare: flareTex() }), []);
  useEffect(() => () => Object.values(tex).forEach((t) => t.dispose()), [tex]);

  useEffect(() => {
    const v = s.current;
    const tl = gsap.timeline({ paused: true });
    tl.to(v, { clock: 12, duration: 12, ease: 'none' }, 0)
      // singularity ignition: everything starts lit and decays from frame 1
      .to(v, { ignite: 0, duration: 0.8, ease: 'power2.out' }, 0.05)
      .to(v, { flare: 0, duration: 1.1, ease: 'power3.out' }, 0.06)
      .to(v, { shake: 0, duration: 0.5, ease: 'power2.out' }, 0)
      .to(v, { burst: 1, duration: 1.2, ease: 'power2.out' }, 0)
      // warp thrust from the first frame, easing off as the camera arrives
      .to(v, { warp: 0, duration: 1.6, ease: 'power3.out' }, 1.0)
      .to(v, { assemble: 1, duration: 2.1, ease: 'power2.inOut' }, 0.15)
      .to(v, { swirl: 0, duration: 2.1, ease: 'power2.out' }, 0.15)
      .to(v, { spin: 0.4, duration: 2.4, ease: 'power2.out' }, 0.3)
      // camera thrusts in, then sweeps around the rings
      .to(v, { camZ: 6.2, duration: 2.0, ease: 'power4.out' }, 0)
      .to(v, { camA: -0.35, camE: 0.12, duration: 2.0, ease: 'power2.out' }, 0)
      .to(v, { camA: 0.42, camE: -0.1, camZ: 7.6, duration: 1.7, ease: 'sine.inOut' }, 2.0)
      // forging: each ring's coins pop in red-hot and cool into gold
      .to(v, { band0: 1, duration: 0.9, ease: 'back.out(1.8)' }, 1.4)
      .to(v, { band1: 1, duration: 0.9, ease: 'back.out(1.8)' }, 1.58)
      .to(v, { band2: 1, duration: 0.9, ease: 'back.out(1.8)' }, 1.76)
      .to(v, { heat: 1.1, duration: 0.35, ease: 'power2.out' }, 1.4)
      .to(v, { heat: 0, duration: 1.8, ease: 'power2.inOut' }, 1.85)
      .to(v, { sweepX: 7, duration: 1.8, ease: 'power1.inOut' }, 2.0)
      // settle in front and close in around the logo
      .to(v, { camA: 0, camE: 0, camZ: REF_Z, duration: 0.65, ease: 'power3.inOut' }, 3.55)
      .to(v, { shrink: 1, duration: 0.6, ease: 'power3.inOut' }, 3.6)
      // the orbits level out into halos before the emblem appears, so they never cross it
      .to(v, { flat: 1, duration: 0.7, ease: 'power3.inOut' }, 3.3)
      // the emblem: same moment and easing as the HTML logo's logoIn used to have, then it
      // glows warm through the impact and cools
      .set(v, { emblemSpin: -3.49, emblemGlow: 1.2 }, 3.95)
      .to(v, { emblem: 1, emblemSpin: 0, duration: 1, ease: 'expo.out' }, 3.95)
      .to(v, { emblemGlow: 0, duration: 1.4, ease: 'power2.out' }, IMPACT + 0.1)
      .to(v, { spin: 2.2, duration: 0.35, ease: 'power2.in' }, 3.6)
      .to(v, { spin: 0, duration: 1.6, ease: 'power2.out' }, IMPACT)
      // impact
      .to(v, { flash: 1, duration: 0.1, ease: 'power2.out' }, IMPACT - 0.08)
      .to(v, { flash: 0, duration: 0.9, ease: 'power2.out' }, IMPACT + 0.05)
      .to(v, { shake: 1, duration: 0.05 }, IMPACT)
      .to(v, { shake: 0, duration: 0.6, ease: 'power2.out' }, IMPACT + 0.05)
      .fromTo(v, { wave: 0 }, { wave: 1, duration: 1.4, ease: 'power2.out' }, IMPACT)
      .to(v, { rays: 1, duration: 1.2, ease: 'power2.out' }, IMPACT + 0.1)
      .to(v, { dustAlpha: 0.6, dustSize: 30, duration: 1.4 }, IMPACT)
      .to(v, { camZ: 6.8, duration: 3, ease: 'sine.inOut' }, IMPACT + 0.2);
    v.timeline = tl;
    return () => tl.kill();
  }, []);

  // exit: the vortex and emblem glide (and grow) onto the login hero's spot, settling into the
  // same pose the login background starts in, while the effects fade; Intro.jsx then dissolves
  // the dark backdrop over the login page, where the same vortex is waiting underneath.
  // The camera eases into the hero's lens and distance (HERO_CAM) and the lights into its rig,
  // so at the end both scenes draw the same picture: no jump in size, place or light.
  useEffect(() => {
    if (!leaving || !glide) return undefined;
    const v = s.current;
    v.timeline?.pause();
    const tl = gsap.timeline();
    tl.to(v, { exit: 1, duration: GLIDE, ease: 'power3.inOut' }, 0)
      .to(v, { camZ: HERO_CAM.z, fov: HERO_CAM.fov, duration: GLIDE, ease: 'power3.inOut' }, 0)
      .to(v, {
        camA: 0, camE: 0, shake: 0, shrink: 1, assemble: 1, swirl: 0, flat: 1, band0: 1, band1: 1, band2: 1,
        heat: 0, emblem: 1, emblemSpin: 0, emblemGlow: 0, spin: 0, dustAlpha: 1, dustSize: 38,
        duration: GLIDE * 0.8, ease: 'power2.out',
      }, 0)
      // any flash is cut almost at once, so it can't flare the emblem out as it glides
      .to(v, { flash: 0, ignite: 0, duration: 0.12, ease: 'power2.out' }, 0)
      .to(v, { warp: 0, flare: 0, burst: 1, wave: 1, rays: 0, duration: 0.35, ease: 'power2.out' }, 0);
    return () => tl.kill();
  }, [leaving, glide]);

  useFrame((st, dt) => {
    const v = s.current;
    if (!started.current) {
      // start on the first rendered frame, so the clock and the sound start with the picture
      started.current = true;
      v.timeline?.play(0);
      onStart?.();
    }
    if (!shown.current) {
      shown.current = warm.current.done;
      if (emblem.current) emblem.current.visible = shown.current;
      gyro.current?.traverse((o) => o.isInstancedMesh && (o.visible = shown.current));
    }
    const t = st.clock.elapsedTime;
    const e = v.exit;
    // the pointer, smoothed the same way as on the login hero
    const p = pointer.current;
    const k = Math.min(1, dt * 3);
    p.x += (lastPointer.x - p.x) * k;
    p.y += (lastPointer.y - p.y) * k;

    // camera rig: orbit around the rings, ending straight on; on exit it eases into the login
    // hero's lens and its small pointer parallax
    if (camera.fov !== v.fov) {
      camera.fov = v.fov;
      camera.updateProjectionMatrix();
    }
    gl.toneMappingExposure = 1.05 - 0.05 * e;
    const shake = v.shake * 0.06;
    camera.position.set(
      Math.sin(v.camA) * Math.cos(v.camE) * v.camZ + Math.sin(t * 73) * shake + p.x * 0.6 * e,
      Math.sin(v.camE) * v.camZ + Math.cos(t * 61) * shake - p.y * 0.4 * e,
      Math.cos(v.camA) * Math.cos(v.camE) * v.camZ,
    );
    camera.lookAt(0, 0, 0);

    // where the HTML logo is, in the 3D world (valid once the camera is straight on)
    const { width: w, height: h } = size;
    const box = logoRef.current?.getBoundingClientRect();
    const cx = box ? box.left + box.width / 2 : w / 2;
    const cy = box ? box.top + box.height / 2 : h / 2;
    const tanH = Math.tan(THREE.MathUtils.degToRad(v.fov / 2));
    const perPx = (2 * v.camZ * tanH) / h;
    const perPxRef = (2 * REF_Z * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / h;
    const bigPx = Math.min(w * 0.34, h * 0.36, 360);
    const haloPx = box ? box.width * 0.78 : 120;
    // the vortex on screen, in px: centre and ring-unit radius. It closes in on the logo box,
    // and on exit glides to exactly where the login hero draws its own (fx/heroLayout.js)
    const hero = heroLayout(w, h, true);
    const vx = THREE.MathUtils.lerp(THREE.MathUtils.lerp(w / 2, cx, v.shrink), hero.cx, e);
    const vy = THREE.MathUtils.lerp(THREE.MathUtils.lerp(h / 2, cy, v.shrink), hero.cy, e);
    const vr = THREE.MathUtils.lerp((bigPx * perPxRef * (1 - v.shrink)) / perPx + haloPx * v.shrink, hero.R, e);
    const R = vr * perPx;
    const lx = (vx - w / 2) * perPx;
    const ly = -(vy - h / 2) * perPx;

    const g = gyro.current;
    if (g) {
      g.position.set(lx, ly, 0);
      g.scale.setScalar(R * VORTEX_SCALE);
      // tumbling gyroscope while forging; once level, the login hero's own gentle sway and
      // pointer lean, on the shared clock (limits checked: the innermost dust and coins stay
      // outside the emblem's face)
      const tumble = 1 - v.flat;
      const T = sceneTime();
      g.rotation.set(
        (0.32 + (1 - v.assemble) * 0.9) * tumble + (Math.sin(T * 0.5) * 0.05 + p.y * 0.12) * v.flat,
        (t * 0.25 + (1 - v.assemble) * 1.5) * tumble + (Math.sin(T * 0.37) * 0.08 + p.x * 0.15) * v.flat,
        p.x * -0.12 * v.flat,
      );
    }
    // the emblem: at the exact centre of the rings, same scale, leaning gently with the pointer
    v.tiltX = p.y * 0.35;
    v.tiltY = p.x * 0.5;
    if (emblem.current) {
      emblem.current.position.set(lx, ly, 0);
      emblem.current.scale.setScalar(R * VORTEX_SCALE);
    }
    // anamorphic flare: a wide soft streak and a thin hot core, at ignition and again at impact
    const fl = Math.max(v.flare, v.flash * 0.85);
    flares.current.forEach((f, i) => {
      if (!f) return;
      const len = R * (i ? 9 : 14) * (0.55 + 0.45 * fl);
      f.position.set(lx, ly, 0.25);
      f.scale.set(len, R * (i ? 0.07 : 0.32), 1);
      f.material.opacity = fl * (i ? 1 : 0.75);
    });
    // opening shockwave ring
    if (openWave.current) {
      const b = v.burst;
      openWave.current.position.set(lx, ly, 0.15);
      openWave.current.scale.setScalar(R * (0.3 + b * 9));
      openWave.current.material.opacity = b > 0 && b < 1 ? (1 - b) * 0.95 : 0;
    }
    if (spark.current) {
      const k = v.ignite + v.flash;
      spark.current.position.set(lx, ly, 0.2);
      // a crisp, round singularity: a small hot point at ignition, the impact flash wider
      spark.current.scale.setScalar(0.12 + v.ignite * 1.1 + v.flash * R * 4);
      spark.current.material.opacity = Math.min(1, k);
    }
    waves.current.forEach((m, i) => {
      if (!m) return;
      const p = Math.max(0, Math.min(1, (v.wave - i * 0.12) / (1 - i * 0.12)));
      m.position.set(lx, ly, 0.1);
      m.scale.setScalar(R * (1.4 + p * (11 + i * 5)));
      m.material.opacity = p > 0 ? (1 - p) * (i ? 0.55 : 0.9) : 0;
    });
    if (rays.current) {
      // a soft golden aura behind the emblem, only from the impact on (v.rays is 0 until then)
      rays.current.position.set(lx, ly, -0.6);
      rays.current.scale.setScalar(R * (3.2 + v.rays * 1.6));
      rays.current.material.opacity = v.rays * (0.26 + 0.05 * Math.sin(t * 2.2));
      rays.current.material.rotation = t * 0.05;
    }
    if (embers.current) {
      embers.current.visible = e < 0.02; // the impact debris stays behind when the vortex glides off
      embers.current.position.set(lx, ly, 0.3);
      embers.current.scale.setScalar(R * 1.1);
    }
    // lights: the intro's rig, easing on exit into the login hero's (HERO_LIGHTS), so the metal
    // is lit the same when that scene takes over
    const { key: hk, fill: hf, cursor: hc } = HERO_LIGHTS;
    if (keyLight.current) {
      keyLight.current.position.lerpVectors(KEY_POS, HERO_KEY, e);
      keyLight.current.intensity = THREE.MathUtils.lerp(1.4, hk.intensity, e);
    }
    if (rim.current) {
      rim.current.position.lerpVectors(RIM_POS, HERO_FILL, e);
      rim.current.intensity = THREE.MathUtils.lerp(2.2 + v.heat * 0.6, hf.intensity, e);
      rim.current.color.lerpColors(RIM_COLOR, HERO_FILL_COLOR, e);
    }
    if (sweep.current) {
      sweep.current.position.set(
        THREE.MathUtils.lerp(v.sweepX, p.x * hc.follow[0], e),
        THREE.MathUtils.lerp(1.6, p.y * hc.follow[1], e),
        THREE.MathUtils.lerp(3, hc.z, e),
      );
      sweep.current.intensity = THREE.MathUtils.lerp(45, hc.intensity, e);
      sweep.current.distance = THREE.MathUtils.lerp(12, hc.distance, e);
      sweep.current.color.lerpColors(SWEEP_COLOR, HERO_CURSOR_COLOR, e);
    }
    if (bloom.current) {
      // fading out while the vortex glides off: the login hero has no bloom, and the gold
      // emblem keeps its metal highlights
      const boost = v.heat * 0.15 + v.flash * 1.0 + v.ignite * 1.2 + v.flare * 0.4;
      bloom.current.intensity = (0.85 + boost) * (1 - e);
    }
    if (chroma.current) {
      const c = 0.0004 + v.warp * 0.0028 + v.flash * 0.0018 + v.shake * 0.0008 + v.flare * 0.002;
      chroma.current.offset.set(c, c * 0.6);
    }
  });

  return (
    <>
      <color attach="background" args={['#020202']} />
      <fog attach="fog" args={['#020202', 14, 40]} />
      {/* built after the first frames, so the ignition shows at once */}
      <StudioEnvironment defer />
      <ambientLight intensity={0.12} />
      <directionalLight ref={keyLight} position={[3, 4, 5]} intensity={1.4} color="#fff1c9" />
      {/* warm rim light from behind outlines the coins and the emblem */}
      <directionalLight ref={rim} position={[-2, 3, -6]} intensity={2.2} color="#ffb547" />
      <pointLight ref={sweep} intensity={45} distance={12} color="#fff3c4" />
      <Warp s={s} count={low ? 500 : 1600} />
      <Starfield count={low ? 250 : 650} alpha={0.85} />
      <sprite ref={rays}>
        <spriteMaterial map={tex.rays} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} />
      </sprite>
      <Gyroscope ref={gyro} state={s} dust={low ? 700 : 2000} coins={low ? 6 : 8} scatter={4.6} />
      <BrandEmblem3D ref={emblem} state={s} />
      <Embers s={s} count={low ? 260 : 700} holder={embers} />
      <sprite ref={openWave}>
        <spriteMaterial map={tex.ring} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} />
      </sprite>
      {[0, 1].map((i) => (
        <sprite key={i} ref={(el) => (waves.current[i] = el)}>
          <spriteMaterial map={tex.ring} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} />
        </sprite>
      ))}
      <sprite ref={spark}>
        <spriteMaterial map={tex.glow} transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} />
      </sprite>
      {[0, 1].map((i) => (
        <sprite key={i} ref={(el) => (flares.current[i] = el)}>
          <spriteMaterial map={tex.flare} transparent opacity={0} depthWrite={false} depthTest={false} blending={THREE.AdditiveBlending} />
        </sprite>
      ))}
      {!low && (
        <EffectComposer multisampling={0}>
          <Bloom ref={bloom} mipmapBlur luminanceThreshold={0.6} luminanceSmoothing={0.25} intensity={0.85} />
          <ChromaticAberration ref={chroma} offset={new THREE.Vector2(0.001, 0.0006)} radialModulation={false} modulationOffset={0} />
          <Vignette eskil={false} offset={0.22} darkness={0.8} />
          {/* with a composer, three.js no longer tone-maps the final image; without this, bright
              gold plus bloom clips straight to white */}
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        </EffectComposer>
      )}
    </>
  );
}

export default function IntroScene({ logoRef, low, leaving = false, glide = false, onStart }) {
  return (
    <Canvas
      className="intro-canvas"
      dpr={dprRange()}
      camera={{ fov: FOV, position: [0, 0, 15], near: 0.1, far: 80 }}
      gl={{ antialias: !low, powerPreference: 'high-performance', alpha: false }}
      onCreated={({ gl }) => {
        // filmic tone mapping keeps the gold's highlights rich instead of clipping to white
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
    >
      <Show logoRef={logoRef} low={low} leaving={leaving} glide={glide} onStart={onStart} />
    </Canvas>
  );
}
