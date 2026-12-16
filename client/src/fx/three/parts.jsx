import { useFrame, useThree } from '@react-three/fiber';
import { forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { traceAlpha } from './traceMark.js';

// Shared WebGL pieces for the intro and the login/customer backgrounds:
// a studio light environment, the logo's three orbits as a vortex of gold stardust and mini
// coins, the brand emblem at their centre, and drifting logo coins.

// Same three ring planes as the 2D version in lib/goldRings.js
export const RING_TILTS = [
  [1.2, 0],
  [1.2, (Math.PI * 2) / 3],
  [1.2, (Math.PI * 4) / 3],
];
// With `flat` = 1 the orbits level out into near-concentric halos facing the camera, so the dust
// and coins circle the perimeter of the centre emblem instead of sweeping across it.
// Each target is close to its ring's own tilt (π flips a ring onto itself); the steepest is
// ~0.3 rad. With the scenes' small sway (<= 0.05 / 0.08 rad) and pointer lean, the innermost
// dust and coins stay outside the emblem's face (checked: >= 0.46 vs the 0.42 bezel).
const FLAT_TILTS = [
  [0.28, 0.1],
  [-0.2, Math.PI - 0.16],
  [0.12, Math.PI + 0.22],
];
// The three streams hug the emblem (bezel radius 0.42) closely
const RING_RADII = [0.64, 0.6, 0.56];
// Ring units -> scene units: the scenes scale the vortex and the emblem by this, so the
// tighter orbits keep the vortex a strong presence on screen
export const VORTEX_SCALE = 1.15;
const RING_SPIN = [0.55, -0.42, 0.33];
const RING_COLORS = ['#facc15', '#fde68a', '#eab308'];

// ---------- shared between the intro and the login hero ----------
// The intro glides its vortex onto the login hero's spot and the hero's own vortex takes over
// under a cross-dissolve, so for a 1:1 handoff both scenes must draw the very same thing:
// the same clock, pointer, particles (seeded), orbit phase, camera and lights.
const EPOCH = performance.now();
// seconds on one clock for every scene (sway, dust flow, coin spin, emblem bob)
export const sceneTime = () => (performance.now() - EPOCH) / 1000;

// the last pointer position, -0.5..0.5 across the window, so a scene that mounts mid-session
// (the login hero after the intro) leans the same way as the one before it
export const lastPointer = { x: 0, y: 0 };
window.addEventListener(
  'pointermove',
  (e) => {
    lastPointer.x = e.clientX / window.innerWidth - 0.5;
    lastPointer.y = e.clientY / window.innerHeight - 0.5;
  },
  { passive: true },
);

// the login hero's camera and light rig (HeroScene.jsx); the intro eases into the same on exit
export const HERO_CAM = { fov: 40, z: 8 };
export const HERO_LIGHTS = {
  key: { position: [3, 5, 6], intensity: 0.9, color: '#fff1c9' },
  fill: { position: [-5, -3, -2], intensity: 0.6, color: '#eab308' },
  // a point light that follows the pointer: x/y per unit of pointer offset, fixed z
  cursor: { follow: [10, -7], z: 4.5, intensity: 18, distance: 14, color: '#ffe7a3' },
};

// small seeded random (mulberry32), so both scenes lay out the same dust and coins
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// each orbit's extra turn beyond its steady spin (from `spin` boosts), carried over to the next scene
const orbitTurn = [0, 0, 0];

// Soft studio reflections without downloading an HDR file. `defer` builds them two frames after
// mount, so the PMREM render doesn't hold up a scene's very first frame.
let roomScene;
export function StudioEnvironment({ intensity = 0.04, defer = false }) {
  const { gl, scene } = useThree();
  useEffect(() => {
    let pmrem;
    let env;
    let raf;
    const build = () => {
      roomScene ??= new RoomEnvironment();
      pmrem = new THREE.PMREMGenerator(gl);
      env = pmrem.fromScene(roomScene, intensity).texture;
      scene.environment = env;
    };
    if (defer) raf = requestAnimationFrame(() => (raf = requestAnimationFrame(build)));
    else build();
    return () => {
      cancelAnimationFrame(raf);
      scene.environment = null;
      env?.dispose();
      pmrem?.dispose();
    };
  }, [gl, scene, intensity, defer]);
  return null;
}

// Compiles every material in the scene, hidden objects included, in the background
// (KHR_parallel_shader_compile) once the environment map is in place, so the heavy metal
// (coins, emblem) can be held back until it's ready instead of freezing a frame to compile.
// `postFx`: the scene renders through a composer, into a render target, which is a different
// shader variant (no tone mapping, linear output). `when()` gates the start; after `timeout`
// seconds it reports done anyway (the next render then compiles whatever is left).
export function useShaderWarmup({ postFx = false, timeout = 1.2, when = () => true } = {}) {
  const warm = useRef({ done: false, started: false, t0: null });
  useFrame((st) => {
    const w = warm.current;
    if (w.done) return;
    const now = st.clock.elapsedTime;
    w.t0 ??= now;
    if (now - w.t0 > timeout) w.done = true;
    if (w.done || w.started || !st.scene.environment || !when()) return;
    w.started = true;
    const { gl, scene, camera } = st;
    const prev = gl.getRenderTarget();
    const rt = postFx ? new THREE.WebGLRenderTarget(1, 1) : null;
    gl.setRenderTarget(rt);
    gl.compileAsync(scene, camera)
      .catch(() => {})
      .then(() => (w.done = true));
    gl.setRenderTarget(prev);
    rt?.dispose();
  });
  return warm;
}

// has the emblem's traced relief mounted (it builds asynchronously)?
export const emblemBuilt = (group) => {
  let n = 0;
  group?.traverse((o) => o.isMesh && n++);
  return n >= 3;
};

export function goldMaterial(opts = {}) {
  return new THREE.MeshPhysicalMaterial({
    color: '#e8b84a',
    metalness: 1,
    roughness: 0.2,
    clearcoat: 0.7,
    clearcoatRoughness: 0.12,
    envMapIntensity: 0.95,
    ...opts,
  });
}

// ---------- liquid-gold stardust that flies in from a scatter and settles on a ring ----------
// Once settled, each mote slides along the ring at its own pace, so the ring reads as a flowing
// stream. Every mote is drawn as a short glint stretched along its direction of travel
// (projected to the screen), with a white-gold 24K core fading to soft edges: motion blur.
const dustVertex = /* glsl */ `
  uniform float uT;
  uniform float uTime;
  uniform float uSize;
  uniform float uAlpha;
  uniform float uSwirl;
  uniform float uFlow;
  uniform float uBreath;
  uniform float uTwinkle;
  uniform float uAspect;
  attribute vec3 aStart;
  attribute float aDelay;
  attribute float aSeed;
  varying float vA;
  varying vec2 vDir;
  void main() {
    float k = clamp((uT - aDelay) / (1.0 - aDelay), 0.0, 1.0);
    k = k < 0.5 ? 4.0 * k * k * k : 1.0 - pow(-2.0 * k + 2.0, 3.0) / 2.0;
    vec3 p = mix(aStart, position, k);
    // vortex: sparks spiral around the ring axis while they fly in
    float sw = (1.0 - k) * uSwirl * (0.6 + aSeed);
    // flow: each mote slides along the ring at its own speed
    sw += uTime * uFlow * (0.4 + aSeed);
    p.xy = mat2(cos(sw), -sin(sw), sin(sw), cos(sw)) * p.xy;
    p.xy *= 1.0 + sin(uTime * 0.9 + aSeed * 23.0) * uBreath * k;
    p += vec3(sin(uTime * 1.9 + aSeed * 31.0), cos(uTime * 1.6 + aSeed * 17.0), sin(uTime * 1.3 + aSeed * 7.0)) * 0.004;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    // the orbit tangent on screen, for the motion-blur streak (in pixel proportions)
    vec4 ahead = projectionMatrix * (modelViewMatrix * vec4(p + normalize(vec3(-p.y, p.x, 0.0) + 1e-5) * 0.02, 1.0));
    vec2 d = (ahead.xy / ahead.w - gl_Position.xy / gl_Position.w) * vec2(uAspect, 1.0);
    vDir = length(d) > 1e-6 ? normalize(d) : vec2(1.0, 0.0);
    gl_PointSize = uSize * (0.45 + aSeed) / -mv.z;
    float tw = 0.65 + 0.35 * sin(uTime * 3.0 * uTwinkle + aSeed * 50.0);
    vA = tw * uAlpha * (0.3 + 0.7 * k);
  }
`;
const dustFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uBokeh;
  uniform float uThin;
  varying float vA;
  varying vec2 vDir;
  void main() {
    // squeeze the sprite across the direction of travel: a glint stretched along the orbit
    vec2 q = gl_PointCoord - 0.5;
    q.y = -q.y;
    vec2 n = vec2(-vDir.y, vDir.x);
    float d = length(vec2(dot(q, vDir), dot(q, n) * uThin));
    // fine dust: a hot white-gold core in a liquid-gold glint; bokeh: a soft disc with a faint rim
    float fine = smoothstep(0.5, 0.0, d);
    fine *= fine;
    float core = smoothstep(0.16, 0.0, d);
    float disc = smoothstep(0.5, 0.36, d) * 0.55 + smoothstep(0.5, 0.0, d) * 0.25;
    float a = mix(fine, disc, uBokeh);
    vec3 col = mix(uColor, vec3(1.0, 0.95, 0.8), core * (1.0 - uBokeh) * 0.85);
    gl_FragColor = vec4(col * (1.0 + a * 1.2), a * vA);
  }
`;

// Layers of dust on each ring: a tight, silky stream of liquid gold (thin streaks), and a few
// soft bokeh motes just around it for depth.
const DUST_LAYERS = [
  { share: 1, spread: 0.02, zSpread: 0.04, size: 1.7, alpha: 1, flow: 0.5, breath: 0.01, twinkle: 1, bokeh: 0, thin: 3.2 },
  { share: 0.08, spread: 0.05, zSpread: 0.12, size: 2.4, alpha: 0.32, flow: 0.28, breath: 0.02, twinkle: 0.35, bokeh: 1, thin: 1 },
];

function makeDust(count, ringRadius, color, scatter, layer = DUST_LAYERS[0], seed0 = 1) {
  const random = seeded(seed0);
  const pos = new Float32Array(count * 3);
  const start = new Float32Array(count * 3);
  const delay = new Float32Array(count);
  const seed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const a = random() * Math.PI * 2;
    // bright core with a soft edge, like the 2D rings
    const spread = (random() + random() + random() - 1.5) * layer.spread;
    const r = ringRadius * (1 + spread);
    pos.set([Math.cos(a) * r, Math.sin(a) * r, (random() - 0.5) * layer.zSpread], i * 3);
    // scattered start: a wide shell, some of it behind the camera for a fly-through feel
    const u = random() * Math.PI * 2;
    const v = Math.acos(2 * random() - 1);
    const s = scatter * (0.5 + random());
    start.set([Math.sin(v) * Math.cos(u) * s, Math.sin(v) * Math.sin(u) * s * 0.7, Math.cos(v) * s], i * 3);
    delay[i] = random() * 0.35;
    seed[i] = random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aStart', new THREE.BufferAttribute(start, 3));
  geo.setAttribute('aDelay', new THREE.BufferAttribute(delay, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    vertexShader: dustVertex,
    fragmentShader: dustFragment,
    uniforms: {
      uT: { value: 1 },
      uTime: { value: 0 },
      uSize: { value: 60 },
      uAlpha: { value: 1 },
      uSwirl: { value: 0 },
      uFlow: { value: layer.flow },
      uBreath: { value: layer.breath },
      uTwinkle: { value: layer.twinkle },
      uBokeh: { value: layer.bokeh },
      uThin: { value: layer.thin },
      uAspect: { value: 1 },
      uColor: { value: new THREE.Color(color) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  return { geo, mat, layer };
}

// ---------- mini gold coins orbiting on the rings ----------
// A bevelled disc, 1 unit in radius, facing +z; its faces carry the stamped coin texture
export function coinGeometry() {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, 1, 0, Math.PI * 2, false);
  const depth = 0.12;
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    curveSegments: 40,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.06,
    bevelSegments: 3,
  });
  g.translate(0, 0, -depth / 2);
  // planar UVs across the faces so the stamp sits centred on both sides
  const p = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 2.12 + 0.5, p.getY(i) / 2.12 + 0.5);
  return g;
}

const COIN_SIZE = 0.04; // coin radius, in ring units

// Per-coin orbit data for one ring: evenly spaced around it, each with its own fly-in and spin
function makeCoins(n, ringRadius, scatter, ring) {
  const random = seeded(1000 + ring * 97 + n);
  return Array.from({ length: n }, (_, j) => {
    const u = random() * Math.PI * 2;
    const v = Math.acos(2 * random() - 1);
    const s = scatter * (0.5 + random());
    return {
      a: (j / n) * Math.PI * 2 + ring * 0.4 + (random() - 0.5) * 0.25,
      r: ringRadius * (1 + (random() - 0.5) * 0.025),
      start: new THREE.Vector3(Math.sin(v) * Math.cos(u) * s, Math.sin(v) * Math.sin(u) * s * 0.7, Math.cos(v) * s),
      delay: random() * 0.35,
      seed: random(),
      size: COIN_SIZE * (0.88 + random() * 0.24),
      spinRate: (0.8 + random() * 1.4) * (random() < 0.5 ? -1 : 1),
      tilt: (random() - 0.5) * 0.9,
      ph: random() * Math.PI * 2,
    };
  });
}

const easeInOutCubic = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

// The logo's three orbits as a vortex of golden stardust and mini coins (no solid bands):
// each tilted ring carries layers of flowing dust and a few stamped gold coins that revolve
// with it, turning on their own axes.
// `state` is a mutable object the parent animates (GSAP or pointer input):
//   assemble 0..1 (dust and coins fly in), swirl (vortex turns while assembling),
//   spin (extra orbit speed), dustAlpha, dustSize,
//   band0/band1/band2 0..1 (each ring's coins pop in), heat (molten glow on the coins),
//   flat 0..1 (the tilted orbits level out into halos around the centre emblem)
export const Gyroscope = forwardRef(function Gyroscope({ state, dust = 900, coins = 10, scatter = 3.2 }, ref) {
  const yaws = useRef([]);
  const pitches = useRef([]);
  const spinners = useRef([]);
  const coinMeshes = useRef([]);
  const dusts = useMemo(
    () => RING_RADII.map((r, i) =>
      DUST_LAYERS.map((layer, l) =>
        makeDust(Math.max(8, Math.round(dust * layer.share)), r, RING_COLORS[i], scatter, layer, 1 + i * 31 + l * 7),
      ),
    ),
    [dust, scatter],
  );
  const coin = useMemo(() => {
    const map = getCoinTexture();
    const face = goldMaterial({ map, color: '#ffffff', roughness: 0.26, clearcoat: 0.6, emissive: '#ff4d0a', emissiveIntensity: 0 });
    const side = goldMaterial({ color: '#c99528', roughness: 0.3, emissive: '#ff4d0a', emissiveIntensity: 0 });
    // extrude groups: 0 = faces, 1 = rim and bevel
    return { geo: coinGeometry(), mats: [face, side] };
  }, []);
  const orbits = useMemo(() => RING_RADII.map((r, i) => makeCoins(coins, r, scatter, i)), [coins, scatter]);

  useEffect(() => () => dusts.flat().forEach((d) => { d.geo.dispose(); d.mat.dispose(); }), [dusts]);
  useEffect(() => () => {
    coin.geo.dispose();
    coin.mats.forEach((m) => m.dispose());
  }, [coin]);

  // extra turn from `spin`, picked up from the scene before this one (see orbitTurn)
  const angle = useRef(null);
  angle.current ??= [...orbitTurn];
  const dummy = useMemo(() => new THREE.Object3D(), []);
  useFrame((st, dt) => {
    const s = state.current;
    const t = sceneTime();
    const assemble = s.assemble ?? 1;
    const swirl = s.swirl ?? 0;
    const f = s.flat ?? 0;
    coin.mats.forEach((m) => (m.emissiveIntensity = s.heat ?? 0));
    for (let i = 0; i < 3; i++) {
      angle.current[i] += dt * (s.spin || 0) * (i === 1 ? -1 : 1);
      orbitTurn[i] = angle.current[i];
      if (spinners.current[i]) spinners.current[i].rotation.z = t * RING_SPIN[i] + angle.current[i];
      if (yaws.current[i]) yaws.current[i].rotation.y = RING_TILTS[i][1] * (1 - f) + FLAT_TILTS[i][1] * f;
      if (pitches.current[i]) pitches.current[i].rotation.x = RING_TILTS[i][0] * (1 - f) + FLAT_TILTS[i][0] * f;
      dusts[i].forEach((d) => {
        const u = d.mat.uniforms;
        u.uT.value = assemble;
        u.uSwirl.value = swirl;
        u.uTime.value = t;
        u.uAlpha.value = (s.dustAlpha ?? 1) * d.layer.alpha;
        u.uSize.value = (s.dustSize ?? 60) * d.layer.size * st.viewport.dpr;
        u.uAspect.value = st.size.width / Math.max(1, st.size.height);
      });

      // coins: fly in with the dust, pop in with their ring, then revolve and turn
      const mesh = coinMeshes.current[i];
      if (!mesh) continue;
      const pop = Math.max(0, s[`band${i}`] ?? 1);
      orbits[i].forEach((c, j) => {
        const k = easeInOutCubic(Math.min(1, Math.max(0, (assemble - c.delay) / (1 - c.delay))));
        const sw = (1 - k) * swirl * (0.6 + c.seed);
        const x = THREE.MathUtils.lerp(c.start.x, Math.cos(c.a) * c.r, k);
        const y = THREE.MathUtils.lerp(c.start.y, Math.sin(c.a) * c.r, k);
        dummy.position.set(
          x * Math.cos(sw) - y * Math.sin(sw),
          x * Math.sin(sw) + y * Math.cos(sw) + Math.sin(t * 1.3 + c.ph) * 0.01,
          THREE.MathUtils.lerp(c.start.z, 0, k),
        );
        dummy.rotation.set(c.tilt + Math.sin(t * 0.8 + c.ph) * 0.25, t * c.spinRate + c.ph, c.a);
        dummy.scale.setScalar(Math.max(0.0001, c.size * pop * (0.25 + 0.75 * k)));
        dummy.updateMatrix();
        mesh.setMatrixAt(j, dummy.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group ref={ref}>
      {RING_TILTS.map(([rx, ry], i) => (
        <group key={i} ref={(el) => (yaws.current[i] = el)} rotation={[0, ry, 0]}>
          <group ref={(el) => (pitches.current[i] = el)} rotation={[rx, 0, 0]}>
            <group ref={(el) => (spinners.current[i] = el)}>
              {dusts[i].map((d, l) => (
                <points key={l} geometry={d.geo} material={d.mat} frustumCulled={false} />
              ))}
              <instancedMesh
                key={coins}
                ref={(el) => (coinMeshes.current[i] = el)}
                args={[coin.geo, coin.mats, coins]}
                frustumCulled={false}
              />
            </group>
          </group>
        </group>
      ))}
    </group>
  );
});

// ---------- the brand emblem at the centre of the orbits ----------
// A jewel-like medallion, like a luxury watch dial: an obsidian dial in a bevelled 24K gold
// bezel, with the Loyalty360 mark raised from it in gold relief. The relief is the logo's own
// outline (traced from the PNG, fx/three/traceMark.js) extruded with a soft bevel, and its face
// carries the PNG itself as colour and bump, so it is exact and crisp, never blocky.
export const EMBLEM_R = 0.42; // bezel radius, in ring units (the orbits sit at 0.56..0.64)
const DIAL_DEPTH = 0.04;
const BEZEL_INNER = EMBLEM_R * 0.86;
const MARK_W = BEZEL_INNER * 1.72; // the mark's width on the dial
const RELIEF = { depth: 0.014, bevelThickness: 0.01, bevelSize: 0.0035, bevelSegments: 3 };
const MARK_TRACE = 256; // trace resolution (px); the outline matches the PNG to ~99%

let emblemAssets;
function loadEmblemAssets() {
  if (emblemAssets) return emblemAssets;
  const map = new THREE.TextureLoader().load('/brand/logo-mark.png');
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  // the mark's outline as THREE.Shapes, MARK_W across and centred
  const shapes = new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const n = MARK_TRACE;
      const c = document.createElement('canvas');
      c.width = c.height = n;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, n, n);
      const rgba = ctx.getImageData(0, 0, n, n).data;
      const alpha = new Uint8Array(n * n);
      for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3];
      const toV = (pts) => pts.map(([x, y]) => new THREE.Vector2((x / n - 0.5) * MARK_W, (0.5 - y / n) * MARK_W));
      resolve(
        traceAlpha(alpha, n, n).map((s) => {
          const shape = new THREE.Shape(toV(s.outer));
          s.holes.forEach((h) => shape.holes.push(new THREE.Path(toV(h))));
          return shape;
        }),
      );
    };
    img.onerror = reject;
    img.src = '/brand/logo-mark.png';
  });
  emblemAssets = { map, shapes };
  return emblemAssets;
}

function bezelGeometry() {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, EMBLEM_R, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, BEZEL_INNER, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const depth = DIAL_DEPTH;
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    curveSegments: 128,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.012,
    bevelSegments: 5,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

// Reads from the parent's mutable `state` (all optional):
//   emblem 0..1 (scale in), emblemSpin (extra turn around its face, radians),
//   emblemGlow (extra warm glow, e.g. at impact), tiltX/tiltY (pointer lean, radians)
export const BrandEmblem3D = forwardRef(function BrandEmblem3D({ state }, ref) {
  const body = useRef();
  const [relief, setRelief] = useState(null);
  const { geos, mats } = useMemo(() => {
    const { map } = loadEmblemAssets();
    const dial = new THREE.CylinderGeometry(BEZEL_INNER + 0.004, BEZEL_INNER + 0.004, DIAL_DEPTH, 128, 1);
    dial.rotateX(Math.PI / 2); // faces the camera
    return {
      geos: { dial, bezel: bezelGeometry() },
      mats: {
        dial: new THREE.MeshPhysicalMaterial({
          color: '#08080a',
          metalness: 0.35,
          roughness: 0.16,
          clearcoat: 1,
          clearcoatRoughness: 0.03,
          envMapIntensity: 1.3,
        }),
        bezel: goldMaterial({ color: '#f2c75c', roughness: 0.13, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.15 }),
        // relief face: the PNG's own gold shading, with its light/dark detail as bump, on polished metal
        face: new THREE.MeshPhysicalMaterial({
          map,
          bumpMap: map,
          bumpScale: 1.2,
          color: '#fff8e8',
          metalness: 0.85,
          roughness: 0.2,
          clearcoat: 1,
          clearcoatRoughness: 0.06,
          envMapIntensity: 1.35,
          emissive: '#fff1d0',
          emissiveMap: map,
          emissiveIntensity: 0.14,
        }),
        // relief walls and bevel: brighter gold, so the mark's edges catch the rim light
        edge: goldMaterial({ color: '#f5cf6a', roughness: 0.15, clearcoat: 1 }),
      },
    };
  }, []);

  useEffect(() => {
    let live = true;
    let g = null;
    loadEmblemAssets()
      .shapes.then((shapes) => {
        if (!live) return;
        g = new THREE.ExtrudeGeometry(shapes, { steps: 1, bevelEnabled: true, ...RELIEF });
        // UVs across the mark, so the PNG lands exactly on its own outline
        const p = g.attributes.position;
        const uv = g.attributes.uv;
        for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / MARK_W + 0.5, p.getY(i) / MARK_W + 0.5);
        setRelief(g);
      })
      .catch(() => {});
    return () => {
      live = false;
      g?.dispose();
    };
  }, []);
  useEffect(() => () => {
    Object.values(geos).forEach((g) => g.dispose());
    Object.values(mats).forEach((m) => m.dispose());
  }, [geos, mats]);

  useFrame((st) => {
    const s = state.current;
    const b = body.current;
    if (!b) return;
    const t = sceneTime();
    const shown = s.emblem ?? 1;
    b.visible = shown > 0.002;
    b.scale.setScalar(Math.max(0.0001, shown));
    b.position.set(0, Math.sin(t * 1.1) * 0.01, 0);
    b.rotation.set(
      (s.tiltX ?? 0) + Math.sin(t * 0.7) * 0.04,
      (s.tiltY ?? 0) + Math.sin(t * 0.5) * 0.06,
      s.emblemSpin ?? 0,
    );
    mats.face.emissiveIntensity = 0.14 + (s.emblemGlow ?? 0);
  });

  return (
    <group ref={ref}>
      <group ref={body}>
        <mesh geometry={geos.dial} material={mats.dial} />
        <mesh geometry={geos.bezel} material={mats.bezel} />
        {/* extrude groups: 0 = faces (the PNG), 1 = walls and bevel (gold) */}
        {relief && <mesh geometry={relief} material={[mats.face, mats.edge]} position={[0, 0, DIAL_DEPTH / 2]} />}
      </group>
    </group>
  );
});

// ---------- far starfield / bokeh dust ----------
const starVertex = /* glsl */ `
  uniform float uTime;
  uniform float uSize;
  attribute float aSeed;
  varying float vA;
  void main() {
    vec3 p = position;
    p.y += sin(uTime * 0.2 + aSeed * 20.0) * 0.25;
    p.x += cos(uTime * 0.15 + aSeed * 11.0) * 0.25;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * (0.3 + aSeed * aSeed * 1.6) / -mv.z;
    vA = 0.25 + 0.45 * (0.5 + 0.5 * sin(uTime * 1.2 + aSeed * 40.0));
  }
`;
const starFragment = /* glsl */ `
  uniform float uAlpha;
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.05, d);
    gl_FragColor = vec4(vec3(1.0, 0.86, 0.5), a * vA * uAlpha);
  }
`;
export function Starfield({ count = 600, radius = 14, alpha = 1 }) {
  const { geo, mat } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      pos.set([(Math.random() - 0.5) * radius * 2.4, (Math.random() - 0.5) * radius * 1.4, -Math.random() * radius - 1], i * 3);
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({
      vertexShader: starVertex,
      fragmentShader: starFragment,
      uniforms: { uTime: { value: 0 }, uSize: { value: 70 }, uAlpha: { value: alpha } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geo: g, mat: m };
  }, [count, radius, alpha]);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  useFrame((st) => {
    mat.uniforms.uTime.value = st.clock.elapsedTime;
    mat.uniforms.uSize.value = 70 * st.viewport.dpr;
  });
  return <points geometry={geo} material={mat} frustumCulled={false} />;
}

// ---------- gold coins stamped with the Loyalty360 mark ----------
let coinTexture;
export function getCoinTexture() {
  if (coinTexture) return coinTexture;
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size * 0.38, size * 0.32, size * 0.05, size / 2, size / 2, size / 2);
  g.addColorStop(0, '#fff1bf');
  g.addColorStop(0.45, '#e9b949');
  g.addColorStop(1, '#8a5a0b');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  // rim grooves
  ctx.strokeStyle = 'rgba(90,55,5,0.55)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.43, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,190,0.5)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.41, 0, Math.PI * 2);
  ctx.stroke();
  coinTexture = new THREE.CanvasTexture(c);
  coinTexture.colorSpace = THREE.SRGBColorSpace;
  coinTexture.anisotropy = 4;
  const img = new Image();
  img.onload = () => {
    // embossed mark: dark offset shadow, then the mark itself
    const s = size * 0.6;
    const o = (size - s) / 2;
    ctx.globalAlpha = 0.55;
    ctx.filter = 'brightness(0.25)';
    ctx.drawImage(img, o + 5, o + 6, s, s);
    ctx.filter = 'none';
    ctx.globalAlpha = 1;
    ctx.drawImage(img, o, o, s, s);
    coinTexture.needsUpdate = true;
  };
  img.src = '/brand/logo-mark.png';
  return coinTexture;
}

// Coins drifting through the scene, turning slowly. Shared geometry, one draw call each.
export function Coins({ count = 10, area = [9, 5.5], depth = [-6, 1.5], pointer }) {
  const group = useRef();
  const { geo, mats, items } = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.42, 0.42, 0.07, 64, 1);
    g.rotateX(Math.PI / 2); // face the camera
    const map = getCoinTexture();
    const face = goldMaterial({ map, color: '#ffffff', roughness: 0.28, clearcoat: 0.4 });
    const side = goldMaterial({ color: '#c99528', roughness: 0.35 });
    const list = Array.from({ length: count }, () => ({
      x: (Math.random() - 0.5) * area[0] * 2,
      y: (Math.random() - 0.5) * area[1] * 2,
      z: depth[0] + Math.random() * (depth[1] - depth[0]),
      s: 0.35 + Math.random() * 0.45,
      rx: Math.random() * 6.28,
      ry: Math.random() * 6.28,
      vx: (Math.random() - 0.5) * 0.5,
      vy: (Math.random() - 0.5) * 0.7,
      fall: 0.06 + Math.random() * 0.12,
      ph: Math.random() * 6.28,
    }));
    // cylinder groups: 0 = side, 1 = top, 2 = bottom
    return { geo: g, mats: [side, face, face], items: list };
  }, [count, area, depth]);
  useEffect(() => () => { geo.dispose(); mats.forEach((m) => m.dispose()); }, [geo, mats]);

  useFrame((st, dt) => {
    const t = st.clock.elapsedTime;
    const kids = group.current?.children || [];
    items.forEach((it, i) => {
      const m = kids[i];
      if (!m) return;
      it.y -= it.fall * dt;
      if (it.y < -area[1] - 1) it.y = area[1] + 1;
      it.rx += it.vx * dt;
      it.ry += it.vy * dt;
      const px = pointer ? pointer.current.x * (1.5 - it.z * 0.15) * 0.35 : 0;
      const py = pointer ? pointer.current.y * (1.5 - it.z * 0.15) * 0.25 : 0;
      m.position.set(it.x + Math.sin(t * 0.3 + it.ph) * 0.3 + px, it.y + py, it.z);
      m.rotation.set(it.rx, it.ry, 0);
    });
  });

  return (
    <group ref={group}>
      {items.map((it, i) => (
        <mesh key={i} geometry={geo} material={mats} scale={it.s} />
      ))}
    </group>
  );
}
