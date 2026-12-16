import { Canvas, useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { dprRange, lowPower, reducedMotion } from '../env.js';
import { POS_BURST_EVENT } from '../spatial.js';
import { coinGeometry, getCoinTexture, goldMaterial, lastPointer, sceneTime, StudioEnvironment, useShaderWarmup } from './parts.jsx';

// The logged-in app's backdrop: one persistent WebGL canvas whose formation and camera morph
// (GSAP) as you move between sidebar sections (fx/spatial.js maps routes to scenes):
//   aura     dashboard: subtle gold dust rising slowly through a faint warm glow, behind the
//            Loyalty Tree hero
//   vault    point of sale: a high-contrast vault grid (floor and back wall) with a scan sweep,
//            and floating gold coins that burst outwards on every sale (POS_BURST_EVENT)
//   galaxy   customers: a spherical constellation of gold, silver and platinum nodes orbiting
//   terrain  insights: an undulating gold data terrain (GLSL displaced mesh, grid + contours)
//   prisms   rewards: a stardust vortex with translucent, gold-rimmed prisms floating in it
//   ripples  campaigns: concentric gold rings with multiplier shockwaves pulsing outwards
//   scan     QR check-in: a volumetric gold scan beam sweeping up and down, with orbital halos
//   calm     everything else: a sparse obsidian-and-gold constellation in depth
// and for the super-admin console:
//   globe    overview: a holographic gold globe wrapped in turning telemetry rings
//   cluster  businesses: clusters of merchant nodes linked to a hub, data packets running along
//   stars    reviews: rings of five-pointed gold stars orbiting, joined as constellations
//   pipeline database: an isometric view of database cylinders streaming packets through a hub
//            into index blocks, with a laser scanning the index
// Nothing is unmounted on a route change: every formation stays in the scene with a 0..1
// weight, and anything at 0 is simply not drawn. The dust is a single point cloud that holds
// four layouts at once and flows between them in the vertex shader.
// Shaders are compiled in the background up front (useShaderWarmup), so the first visit to a
// section doesn't stall. Low-power devices get fewer particles, a coarser terrain and a lower
// pixel ratio; with reduced motion the scene is still and only redraws on a route change.

const SCENES = {
  // kept subtle: it sits behind the dashboard's Loyalty Tree hero
  aura: { cam: [0, 0, 9], look: [0, 0, -1], motes: [1, 0, 0, 0], alpha: 0.6 },
  vault: { cam: [0, 1.8, 8], look: [0, -0.9, -4], motes: [1, 0, 0, 0], alpha: 0.32 },
  galaxy: { cam: [0, 1.4, 10.5], look: [0, 0, -1], motes: [0, 1, 0, 0], alpha: 1 },
  terrain: { cam: [0, 2.7, 7.5], look: [0, -1.3, -6], motes: [1, 0, 0, 0], alpha: 0.28 },
  prisms: { cam: [0, 0.7, 9], look: [0, -0.2, -1], motes: [0, 0, 1, 0], alpha: 0.95 },
  ripples: { cam: [0, 2.5, 7.5], look: [0, -1.5, -5], motes: [1, 0, 0, 0], alpha: 0.32 },
  scan: { cam: [0, 0.8, 8.5], look: [0, 0, -2], motes: [1, 0, 0, 0], alpha: 0.3 },
  calm: { cam: [0, 0, 10], look: [0, 0, -4], motes: [0, 0, 0, 1], alpha: 0.85 },
  globe: { cam: [0, 0.6, 9.5], look: [0, 0, -1], motes: [0, 0, 0, 1], alpha: 0.55 },
  cluster: { cam: [0, 1, 10], look: [0, 0, -2], motes: [0, 0, 0, 1], alpha: 0.5 },
  stars: { cam: [0, 0.2, 9.5], look: [0, 0, -2], motes: [0, 0, 0, 1], alpha: 0.7 },
  pipeline: { cam: [0, 4.6, 8.5], look: [0, -0.4, -1.8], motes: [1, 0, 0, 0], alpha: 0.25 },
};
// which dust layout each scene uses (see Motes): aura, galaxy, vortex or calm
const DUST_OF = (W) => [
  W.aura + W.vault + W.terrain + W.ripples + W.scan + W.pipeline,
  W.galaxy,
  W.prisms,
  W.calm + W.globe + W.cluster + W.stars,
];
const KEYS = Object.keys(SCENES);
const camPose = (name) => {
  const { cam, look } = SCENES[name];
  return { x: cam[0], y: cam[1], z: cam[2], lx: look[0], ly: look[1], lz: look[2] };
};

// ---------- shader helpers ----------
const UV_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
// an additive, depth-free glow material; every one has uFade (its scene weight) and uTime
function glowMaterial(fragmentShader, uniforms = {}, opts = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: UV_VERTEX,
    fragmentShader,
    ...opts,
    uniforms: { uFade: { value: 0 }, uTime: { value: 0 }, ...uniforms },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}
// a material's or group's weight: hide what has faded out, so it costs nothing
const show = (obj, f) => {
  if (obj) obj.visible = f > 0.003;
};

// ---------- gold dust: one point cloud, four layouts ----------
const moteVertex = /* glsl */ `
  uniform float uTime;
  uniform float uSize;
  uniform float uAlpha;
  uniform vec4 uW; // weights: aura, galaxy, vortex, calm
  attribute vec3 aGalaxy;
  attribute vec3 aVortex;
  attribute vec3 aCalm;
  attribute float aSeed;
  attribute float aTier;
  varying float vA;
  varying vec3 vColor;
  vec2 rot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x - s * v.y, s * v.x + c * v.y); }
  void main() {
    float t = uTime;
    // aura: dust rising slowly through a wide volume, swaying as it goes
    vec3 a = position;
    a.y = mod(a.y + t * (0.06 + 0.1 * aSeed) + 6.0, 12.0) - 6.0;
    a.x += sin(t * 0.3 + aSeed * 20.0) * 0.25;
    a.z += cos(t * 0.23 + aSeed * 13.0) * 0.2;
    float edge = smoothstep(6.0, 4.6, abs(a.y));
    // galaxy: shells orbiting the centre, inner ones faster, tilted towards the camera
    vec3 g = aGalaxy;
    g.xz = rot(g.xz, t * 0.16 / (0.5 + length(g) * 0.3) + aSeed * 0.02);
    g.yz = rot(g.yz, 0.4);
    g += vec3(0.0, 0.0, -1.0);
    // vortex: a three-armed spiral turning around its axis
    vec3 v = aVortex;
    v.xz = rot(v.xz, t * 0.45 / (0.4 + length(v.xz) * 0.45));
    v.y += sin(t * 0.8 + aSeed * 30.0) * 0.08;
    v.yz = rot(v.yz, 0.38);
    v += vec3(0.0, -0.4, -1.0);
    // calm: a sparse field in depth, barely drifting
    vec3 c = aCalm + vec3(sin(t * 0.1 + aSeed * 40.0), cos(t * 0.08 + aSeed * 25.0), 0.0) * 0.15;

    float ws = max(1e-4, uW.x + uW.y + uW.z + uW.w);
    vec4 w = uW / ws;
    vec3 p = a * w.x + g * w.y + v * w.z + c * w.w;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float big = step(0.9, aSeed);
    float k = w.x * (0.5 + aSeed) + w.y * mix(0.7, 2.6, big) + w.z * (0.6 + aSeed) + w.w * mix(0.6, 1.9, step(0.85, aSeed));
    gl_PointSize = uSize * k / -mv.z;
    vec3 gold = vec3(1.0, 0.76, 0.28);
    vec3 tier = aTier < 0.5 ? gold : (aTier < 1.5 ? vec3(0.82, 0.85, 0.92) : vec3(0.88, 0.95, 1.0));
    vColor = mix(gold, tier, w.y);
    float tw = 0.6 + 0.4 * sin(t * (1.0 + aSeed * 2.0) + aSeed * 50.0);
    vA = uAlpha * tw * mix(1.0, edge, w.x);
  }
`;
const moteFragment = /* glsl */ `
  varying float vA;
  varying vec3 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    float core = smoothstep(0.14, 0.0, d);
    gl_FragColor = vec4(vColor * (0.6 + a) + core * 0.45, a * a * vA);
  }
`;
const linkVertex = /* glsl */ `
  uniform float uTime;
  attribute float aSeed;
  void main() {
    vec3 p = position + vec3(sin(uTime * 0.1 + aSeed * 40.0), cos(uTime * 0.08 + aSeed * 25.0), 0.0) * 0.15;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const linkFragment = /* glsl */ `
  uniform float uFade;
  void main() { gl_FragColor = vec4(0.92, 0.7, 0.25, 0.15 * uFade); }
`;

function Motes({ w, count, time }) {
  const { points, links } = useMemo(() => {
    const aura = new Float32Array(count * 3);
    const galaxy = new Float32Array(count * 3);
    const vortex = new Float32Array(count * 3);
    const calm = new Float32Array(count * 3);
    const seed = new Float32Array(count);
    const tier = new Float32Array(count);
    const r = Math.random;
    const SHELLS = [1.6, 2.7, 3.8, 5];
    for (let i = 0; i < count; i++) {
      aura.set([(r() - 0.5) * 20, (r() - 0.5) * 12, -9 + r() * 11], i * 3);
      // galaxy: points on four shells, plus a flat orbital band around them
      if (r() < 0.16) {
        const a = r() * Math.PI * 2;
        const rad = 5.6 + r() * 1.6;
        galaxy.set([Math.cos(a) * rad, (r() - 0.5) * 0.25, Math.sin(a) * rad], i * 3);
      } else {
        const rad = SHELLS[Math.floor(r() * SHELLS.length)] * (1 + (r() - 0.5) * 0.08);
        const u = r() * Math.PI * 2;
        const v = Math.acos(2 * r() - 1);
        galaxy.set([Math.sin(v) * Math.cos(u) * rad, Math.cos(v) * rad, Math.sin(v) * Math.sin(u) * rad], i * 3);
      }
      const roll = r();
      tier[i] = roll < 0.6 ? 0 : roll < 0.88 ? 1 : 2;
      // vortex: three spiral arms, with a few motes floating above and below
      const rv = 0.4 + Math.pow(r(), 0.6) * 6;
      const av = Math.floor(r() * 3) * ((Math.PI * 2) / 3) + rv * 0.75 + (r() - 0.5) * 0.5;
      const lift = r() < 0.15 ? (r() - 0.5) * 3 : (r() - 0.5) * 0.3;
      vortex.set([Math.cos(av) * rv, lift, Math.sin(av) * rv], i * 3);
      calm.set([(r() - 0.5) * 26, (r() - 0.5) * 15, -16 + r() * 14], i * 3);
      seed[i] = r();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(aura, 3));
    geo.setAttribute('aGalaxy', new THREE.BufferAttribute(galaxy, 3));
    geo.setAttribute('aVortex', new THREE.BufferAttribute(vortex, 3));
    geo.setAttribute('aCalm', new THREE.BufferAttribute(calm, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.setAttribute('aTier', new THREE.BufferAttribute(tier, 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: moteVertex,
      fragmentShader: moteFragment,
      uniforms: { uTime: { value: 0 }, uSize: { value: 40 }, uAlpha: { value: 1 }, uW: { value: new THREE.Vector4(1, 0, 0, 0) } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    // the calm field's constellation lines: nearby pairs among its first motes
    const N = Math.min(count, 140);
    const seg = [];
    const segSeed = [];
    const p = (i) => new THREE.Vector3(calm[i * 3], calm[i * 3 + 1], calm[i * 3 + 2]);
    for (let i = 0; i < N; i++) {
      let made = 0;
      for (let j = i + 1; j < N && made < 3; j++) {
        if (p(i).distanceTo(p(j)) < 3.4) {
          seg.push(...p(i).toArray(), ...p(j).toArray());
          segSeed.push(seed[i], seed[j]);
          made++;
        }
      }
    }
    const lgeo = new THREE.BufferGeometry();
    lgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(seg), 3));
    lgeo.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(segSeed), 1));
    const lmat = new THREE.ShaderMaterial({
      vertexShader: linkVertex,
      fragmentShader: linkFragment,
      uniforms: { uTime: { value: 0 }, uFade: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { points: { geo, mat }, links: { geo: lgeo, mat: lmat } };
  }, [count]);
  useEffect(() => () => [points, links].forEach((o) => { o.geo.dispose(); o.mat.dispose(); }), [points, links]);
  const linesRef = useRef();

  useFrame((st) => {
    const W = w.current;
    const u = points.mat.uniforms;
    const t = time();
    u.uTime.value = t;
    u.uSize.value = 46 * st.viewport.dpr;
    u.uW.value.set(...DUST_OF(W));
    u.uAlpha.value = KEYS.reduce((sum, k) => sum + W[k] * SCENES[k].alpha, 0);
    links.mat.uniforms.uTime.value = t;
    links.mat.uniforms.uFade.value = W.calm + W.globe * 0.5;
    show(linesRef.current, W.calm + W.globe);
  });

  return (
    <>
      <points geometry={points.geo} material={points.mat} frustumCulled={false} />
      <lineSegments ref={linesRef} geometry={links.geo} material={links.mat} frustumCulled={false} />
    </>
  );
}

// ---------- aura: the dashboard's warm glow ----------
const auraFragment = /* glsl */ `
  uniform float uFade;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    float r = length((vUv - 0.5) * vec2(1.55, 1.0));
    float breath = 0.85 + 0.15 * sin(uTime * 0.6);
    float a = smoothstep(0.55, 0.0, r) * breath;
    vec3 col = mix(vec3(0.85, 0.5, 0.1), vec3(1.0, 0.86, 0.52), smoothstep(0.35, 0.0, r));
    gl_FragColor = vec4(col, a * 0.16 * uFade);
  }
`;

// ---------- vault: grid floor and wall ----------
const vaultVertex = /* glsl */ `
  varying vec2 vC;
  void main() {
    vC = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const vaultFragment = /* glsl */ `
  uniform float uFade;
  uniform float uTime;
  uniform float uPulse;
  varying vec2 vC;
  float lines(vec2 c) {
    vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c);
    return 1.0 - min(min(g.x, g.y), 1.0);
  }
  void main() {
    float minor = lines(vC);
    float major = lines(vC / 5.0);
    float fade = exp(-length(vC) * 0.07);
    float sweep = exp(-pow((vC.y - (mod(uTime * 3.0, 50.0) - 25.0)) / 1.5, 2.0));
    float a = (minor * 0.2 + major * 0.55) * fade * (1.0 + sweep * 2.0 + uPulse * 2.5);
    vec3 col = mix(vec3(0.85, 0.58, 0.14), vec3(1.0, 0.92, 0.7), clamp(major * 0.6 + sweep * 0.5 + uPulse * 0.4, 0.0, 1.0));
    gl_FragColor = vec4(col, a * uFade);
  }
`;

// floating coins that burst outwards on a sale, then spring back home
function VaultCoins({ w, count, still }) {
  const mesh = useRef();
  const { geo, mats, coins } = useMemo(() => {
    const map = getCoinTexture();
    return {
      geo: coinGeometry(),
      // extrude groups: 0 = faces, 1 = rim and bevel
      mats: [
        goldMaterial({ map, color: '#ffffff', roughness: 0.26, clearcoat: 0.6 }),
        goldMaterial({ color: '#c99528', roughness: 0.3 }),
      ],
      coins: Array.from({ length: count }, (_, i) => {
        const side = i % 2 ? 1 : -1;
        const home = new THREE.Vector3(side * (1.8 + Math.random() * 4.2), -1.2 + Math.random() * 3.6, -4 + Math.random() * 3.5);
        return {
          home,
          pos: home.clone(),
          vel: new THREE.Vector3(),
          rot: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0),
          spin: 0.4 + Math.random() * 0.6,
          boost: 0,
          size: 0.26 + Math.random() * 0.14,
          ph: Math.random() * 6.28,
        };
      }),
    };
  }, [count]);
  useEffect(() => () => { geo.dispose(); mats.forEach((m) => m.dispose()); }, [geo, mats]);

  // a sale: every coin is flung outwards and upwards, spinning hard
  useEffect(() => {
    if (still) return undefined;
    const burst = () => {
      coins.forEach((c) => {
        const out = c.home.clone().setZ(c.home.z + 2).normalize();
        c.vel.addScaledVector(out, 4 + Math.random() * 3).add(new THREE.Vector3(0, 2.5 + Math.random() * 2, 0));
        c.boost = 10 + Math.random() * 8;
      });
      w.current.pulse = 1;
    };
    window.addEventListener(POS_BURST_EVENT, burst);
    return () => window.removeEventListener(POS_BURST_EVENT, burst);
  }, [coins, still, w]);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  useFrame((st, delta) => {
    const f = w.current.vault;
    show(mesh.current, f);
    if (!mesh.current || f <= 0.003) return;
    const dt = Math.min(delta, 0.05);
    const t = still ? 6 : st.clock.elapsedTime;
    coins.forEach((c, i) => {
      if (!still) {
        // spring home with damping, plus a gentle float
        const target = c.home.clone().add(new THREE.Vector3(0, Math.sin(t * 0.8 + c.ph) * 0.18, 0));
        c.vel.addScaledVector(target.sub(c.pos), 6 * dt).multiplyScalar(1 - 2.2 * dt);
        c.pos.addScaledVector(c.vel, dt);
        c.boost *= 1 - 1.6 * dt;
        c.rot.x += (c.spin * 0.6 + c.boost) * dt;
        c.rot.y += (c.spin + c.boost * 0.5) * dt;
      }
      dummy.position.copy(c.pos);
      dummy.rotation.copy(c.rot);
      dummy.scale.setScalar(c.size * f);
      dummy.updateMatrix();
      mesh.current.setMatrixAt(i, dummy.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });

  return <instancedMesh ref={mesh} args={[geo, mats, count]} frustumCulled={false} />;
}

// ---------- terrain: the insights data landscape ----------
const terrainVertex = /* glsl */ `
  uniform float uTime;
  uniform float uAmp;
  varying vec3 vP;
  varying float vH;
  varying vec2 vUv;
  void main() {
    vec3 p = position;
    float h = sin(p.x * 0.32 + uTime * 0.55) * 0.5
      + sin(p.z * 0.45 - uTime * 0.4) * 0.38
      + sin((p.x + p.z) * 0.85 + uTime * 0.9) * 0.14
      + sin(p.x * 1.7 - uTime * 1.3) * 0.05;
    h *= uAmp;
    p.y += h;
    vP = p;
    vH = h;
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const terrainFragment = /* glsl */ `
  uniform float uFade;
  varying vec3 vP;
  varying float vH;
  varying vec2 vUv;
  void main() {
    vec2 c = vP.xz;
    vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c);
    float grid = 1.0 - min(min(g.x, g.y), 1.0);
    float h = vH * 4.0;
    float contour = 1.0 - min(abs(fract(h - 0.5) - 0.5) / fwidth(h), 1.0);
    float edge = smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x) * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.7, vUv.y);
    float lift = 0.55 + 0.45 * smoothstep(-0.6, 0.8, vH);
    float a = (grid * 0.26 + contour * 0.5 + 0.035) * edge * lift;
    vec3 col = mix(vec3(0.7, 0.45, 0.1), vec3(1.0, 0.9, 0.62), smoothstep(-0.4, 0.9, vH));
    gl_FragColor = vec4(col, a * uFade);
  }
`;

// ---------- ripples: campaign multiplier shockwaves ----------
const rippleFragment = /* glsl */ `
  uniform float uFade;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    float r = length(vUv - 0.5) * 32.0;
    float rings = pow(1.0 - abs(fract(r * 0.45 - uTime * 0.3) - 0.5) * 2.0, 14.0);
    float shock = 0.0;
    for (int i = 0; i < 3; i++) {
      float w = fract(uTime / 3.0 + float(i) / 3.0);
      shock += exp(-pow((r - w * 15.0) / (0.35 + w * 0.6), 2.0)) * (1.0 - w) * (1.0 - w);
    }
    float core = exp(-r * 0.5);
    float fade = smoothstep(15.5, 3.0, r);
    float a = (rings * 0.22 + shock * 1.1) * fade + core * 0.5;
    vec3 col = mix(vec3(0.85, 0.55, 0.12), vec3(1.0, 0.93, 0.7), clamp(shock + core, 0.0, 1.0));
    gl_FragColor = vec4(col, a * uFade);
  }
`;

// ---------- scan: the QR check-in beam, disc and halos ----------
const beamVertex = /* glsl */ `
  varying float vY;
  varying float vU;
  void main() {
    vY = position.y;
    vU = uv.x;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const beamFragment = /* glsl */ `
  uniform float uFade;
  uniform float uTime;
  uniform float uScan;
  varying float vY;
  varying float vU;
  void main() {
    float d = vY - uScan;
    float band = exp(-pow(d / 0.3, 2.0));
    float trail = exp(-abs(d) * 1.2) * 0.25;
    float stripes = 0.6 + 0.4 * step(0.5, fract(vU * 48.0 + uTime * 0.2));
    float ends = smoothstep(2.5, 1.6, abs(vY));
    gl_FragColor = vec4(1.0, 0.82, 0.4, (band * 0.75 + trail + 0.03) * stripes * ends * uFade);
  }
`;
const discFragment = /* glsl */ `
  uniform float uFade;
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vec2 q = (vUv - 0.5) * 2.0;
    float r = length(q);
    vec2 c = q * 8.0;
    vec2 g = abs(fract(c - 0.5) - 0.5) / fwidth(c);
    float grid = 1.0 - min(min(g.x, g.y), 1.0);
    float rim = smoothstep(0.9, 0.985, r) * smoothstep(1.0, 0.985, r);
    float radar = smoothstep(0.0, 0.6, fract(atan(q.y, q.x) / 6.2832 + uTime * 0.25));
    float a = (grid * 0.18 * radar + rim * 1.2 + (1.0 - r) * 0.06) * step(r, 1.0);
    gl_FragColor = vec4(1.0, 0.85, 0.45, a * uFade);
  }
`;
const haloFragment = /* glsl */ `
  uniform float uFade;
  uniform float uTime;
  uniform float uDash;
  varying vec2 vUv;
  void main() {
    float dash = uDash > 0.5 ? step(0.45, fract(vUv.x * 72.0 - uTime * 0.5)) : 1.0;
    gl_FragColor = vec4(1.0, 0.8, 0.35, dash * 0.75 * uFade);
  }
`;

// ---------- admin: holographic surfaces, glowing nodes and packet streams ----------
// a see-through gold surface: grid lines (uLines = counts across u and v), a fresnel rim and a
// scan band; back faces dimmer
const holoVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const holoFragment = /* glsl */ `
  uniform float uFade;
  uniform float uTime;
  uniform vec2 uLines;
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  float grid(float x) { return 1.0 - min(abs(fract(x - 0.5) - 0.5) / fwidth(x), 1.0); }
  void main() {
    float g = 0.0;
    if (uLines.x > 0.0) g = max(g, grid(vUv.x * uLines.x));
    if (uLines.y > 0.0) g = max(g, grid(vUv.y * uLines.y));
    float rim = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
    float scan = exp(-pow((fract(vUv.y - uTime * 0.12) - 0.5) / 0.04, 2.0)) * 0.35;
    float a = (g * 0.55 + rim * 0.7 + scan + 0.03) * (gl_FrontFacing ? 1.0 : 0.35);
    gl_FragColor = vec4(mix(vec3(0.9, 0.6, 0.16), vec3(1.0, 0.92, 0.7), rim), a * uFade);
  }
`;
// glowing nodes (round) and review stars (five-pointed), twinkling
const nodeVertex = /* glsl */ `
  uniform float uSize;
  uniform float uTime;
  attribute float aSeed;
  attribute float aScale;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * aScale * (0.8 + 0.2 * sin(uTime * (1.5 + aSeed * 2.0) + aSeed * 40.0)) / -mv.z;
  }
`;
const nodeFragment = /* glsl */ `
  uniform float uFade;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    float core = smoothstep(0.16, 0.0, d);
    gl_FragColor = vec4(vec3(1.0, 0.78, 0.3) * (0.6 + a) + core * 0.5, a * a * uFade);
  }
`;
const starFragment = /* glsl */ `
  uniform float uFade;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float r = length(q) * 2.0;
    float lobes = pow(0.5 + 0.5 * cos(5.0 * atan(q.x, -q.y)), 3.0);
    float s = smoothstep(mix(0.42, 1.0, lobes), mix(0.42, 1.0, lobes) * 0.7, r);
    float glow = smoothstep(1.0, 0.0, r) * 0.25;
    float core = smoothstep(0.3, 0.0, r);
    gl_FragColor = vec4(vec3(1.0, 0.8, 0.32) + core * 0.4, (s + glow) * uFade);
  }
`;
// lines with packets of light running along them: aT goes 0..1 along each stream
const streamVertex = /* glsl */ `
  attribute float aT;
  attribute float aSeed;
  varying float vT;
  varying float vSeed;
  void main() {
    vT = aT;
    vSeed = aSeed;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const streamFragment = /* glsl */ `
  uniform float uFade;
  uniform float uTime;
  uniform float uSpeed;
  uniform float uBase;
  varying float vT;
  varying float vSeed;
  void main() {
    float d = vT - fract(uTime * uSpeed + vSeed);
    float pk = exp(-d * d * 900.0) + exp(-(d + 1.0) * (d + 1.0) * 900.0);
    gl_FragColor = vec4(mix(vec3(0.9, 0.62, 0.18), vec3(1.0, 0.95, 0.78), pk), (uBase + pk) * uFade);
  }
`;
const laserFragment = /* glsl */ `
  uniform float uFade;
  varying vec2 vUv;
  void main() {
    float a = pow(1.0 - abs(vUv.x - 0.5) * 2.0, 3.0) * smoothstep(0.0, 0.2, vUv.y) * smoothstep(1.0, 0.8, vUv.y);
    gl_FragColor = vec4(1.0, 0.9, 0.6, a * uFade);
  }
`;

function nodeMaterial(fragmentShader) {
  return new THREE.ShaderMaterial({
    vertexShader: nodeVertex,
    fragmentShader,
    uniforms: { uFade: { value: 0 }, uTime: { value: 0 }, uSize: { value: 60 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}
function streamMaterial(speed, base) {
  return new THREE.ShaderMaterial({
    vertexShader: streamVertex,
    fragmentShader: streamFragment,
    uniforms: { uFade: { value: 0 }, uTime: { value: 0 }, uSpeed: { value: speed }, uBase: { value: base } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}
// points: [{ p: [x, y, z], s: scale }]
function pointsGeometry(list) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(list.flatMap((n) => n.p)), 3));
  g.setAttribute('aScale', new THREE.BufferAttribute(new Float32Array(list.map((n) => n.s)), 1));
  g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(list.map(() => Math.random())), 1));
  return g;
}
// streams: arrays of THREE.Vector3, each drawn as segments with aT running 0..1 along it
function streamGeometry(paths) {
  const pos = [];
  const t = [];
  const seed = [];
  paths.forEach((pts) => {
    const s = Math.random();
    for (let i = 0; i < pts.length - 1; i++) {
      pos.push(...pts[i].toArray(), ...pts[i + 1].toArray());
      t.push(i / (pts.length - 1), (i + 1) / (pts.length - 1));
      seed.push(s, s);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(t), 1));
  g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(seed), 1));
  return g;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const arc = (a, b, lift) => new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).add(V(0, lift, 0)), b).getPoints(24);

// builds the four admin formations' geometry and materials
function buildAdmin(low) {
  const holo = (lines) =>
    new THREE.ShaderMaterial({
      vertexShader: holoVertex,
      fragmentShader: holoFragment,
      uniforms: { uFade: { value: 0 }, uTime: { value: 0 }, uLines: { value: new THREE.Vector2(...lines) } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

  // cluster: merchant nodes gathered around four cluster heads, all linked to a central hub
  const hub = V(0, 0, -2);
  const nodes = [{ p: hub.toArray(), s: 3 }];
  const links = [];
  const per = low ? 6 : 9;
  for (let c = 0; c < 4; c++) {
    const a = (c / 4) * Math.PI * 2 + 0.4;
    const head = V(Math.cos(a) * 3.4, Math.sin(c * 2.1) * 1.1, -2 + Math.sin(a) * 2.2);
    nodes.push({ p: head.toArray(), s: 2.1 });
    links.push(arc(hub, head, 0.5));
    for (let i = 0; i < per; i++) {
      const n = head.clone().add(V((Math.random() - 0.5) * 1.9, (Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 1.6));
      nodes.push({ p: n.toArray(), s: 0.8 + Math.random() * 0.6 });
      links.push([head, n]);
    }
  }

  // stars: three tilted rings of stars, a few large ones, joined into constellations
  const stars = [];
  const loops = [];
  [[2.4, 10, 0.5], [3.5, 14, -0.35], [4.6, 18, 0.2]].forEach(([r, n, tilt], ring) => {
    const count = low ? Math.ceil(n * 0.6) : n;
    const loop = [];
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + ring;
      const p = V(Math.cos(a) * r, (Math.random() - 0.5) * 0.4, Math.sin(a) * r);
      p.applyAxisAngle(V(1, 0, 0), tilt + 0.25);
      p.add(V(0, 0, -2));
      loop.push(p);
      stars.push({ p: p.toArray(), s: ring === 0 && i % 2 === 0 ? 2.6 : 1 + Math.random() * 0.6 });
    }
    loop.forEach((p, i) => loops.push([p, loop[(i + 1) % loop.length]]));
  });

  // pipeline: three database cylinders stream through a hub into three index blocks
  const dbs = [-4.2, -1.8, 0.6].map((z) => V(-3.4, 0, z));
  const pipeHub = V(0, 0.2, -1.8);
  const blocks = [-0.45, 0, 0.45].map((y) => V(3.2, y - 0.2, -1.8));
  const pipes = [...dbs.map((d) => arc(d.clone().add(V(0.8, 0.3, 0)), pipeHub, 0.9)), ...blocks.map((b) => arc(pipeHub, b.clone().add(V(-0.85, 0, 0)), 0.6))];
  const box = new THREE.BoxGeometry(1.7, 0.28, 1.2);

  return {
    geos: {
      sphere: new THREE.SphereGeometry(2.3, 48, 32),
      ring: new THREE.TorusGeometry(3, 0.012, 8, 220),
      nodes: pointsGeometry(nodes),
      links: streamGeometry(links),
      stars: pointsGeometry(stars),
      loops: streamGeometry(loops),
      db: new THREE.CylinderGeometry(0.75, 0.75, 1.5, 48, 1, true),
      pipes: streamGeometry(pipes),
      hub: pointsGeometry([{ p: pipeHub.toArray(), s: 3.4 }]),
      box: new THREE.EdgesGeometry(box),
      laser: new THREE.PlaneGeometry(0.16, 1.7),
    },
    mats: {
      globe: holo([24, 12]),
      db: holo([0, 4]),
      ring: glowMaterial(haloFragment, { uDash: { value: 0 } }),
      ringDash: glowMaterial(haloFragment, { uDash: { value: 1 } }),
      nodes: nodeMaterial(nodeFragment),
      links: streamMaterial(0.32, 0.12),
      stars: nodeMaterial(starFragment),
      loops: streamMaterial(0.12, 0.1),
      pipes: streamMaterial(0.55, 0.16),
      hub: nodeMaterial(nodeFragment),
      box: new THREE.LineBasicMaterial({ color: '#facc15', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
      laser: glowMaterial(laserFragment, {}, { side: THREE.DoubleSide }),
    },
    layout: { dbs, blocks },
    dispose: () => box.dispose(),
  };
}

function AdminFormations({ w, low, time }) {
  const refs = { globe: useRef(), rings: useRef(), cluster: useRef(), stars: useRef(), pipeline: useRef(), laser: useRef() };
  const admin = useMemo(() => buildAdmin(low), [low]);
  const { geos, mats, layout } = admin;
  useEffect(() => () => {
    Object.values(geos).forEach((g) => g.dispose());
    Object.values(mats).forEach((m) => m.dispose());
    admin.dispose();
  }, [admin, geos, mats]);

  useFrame((st) => {
    const W = w.current;
    const t = time();
    const dpr = st.viewport.dpr;
    Object.values(mats).forEach((m) => {
      if (m.uniforms?.uTime) m.uniforms.uTime.value = t;
      if (m.uniforms?.uSize) m.uniforms.uSize.value = 70 * dpr;
    });
    const fade = { globe: W.globe, ring: W.globe, ringDash: W.globe * 0.8, nodes: W.cluster, links: W.cluster, stars: W.stars, loops: W.stars, db: W.pipeline, pipes: W.pipeline, hub: W.pipeline, laser: W.pipeline };
    Object.entries(fade).forEach(([k, f]) => (mats[k].uniforms.uFade.value = f));
    mats.box.opacity = 0.8 * W.pipeline;
    ['globe', 'cluster', 'stars', 'pipeline'].forEach((k) => show(refs[k].current, W[k]));
    if (refs.globe.current?.visible) {
      refs.globe.current.children[0].rotation.y = t * 0.12;
      refs.rings.current.children.forEach((r, i) => r.rotation.set(1.2 + i * 0.25, i * 0.6, t * (0.2 + i * 0.12) * (i % 2 ? -1 : 1)));
    }
    if (refs.cluster.current?.visible) refs.cluster.current.rotation.y = Math.sin(t * 0.1) * 0.35;
    if (refs.stars.current?.visible) refs.stars.current.rotation.y = t * 0.05;
    if (refs.laser.current) refs.laser.current.position.x = 3.2 + Math.sin(t * 1.4) * 0.8;
  });

  return (
    <>
      <group ref={refs.globe} position={[0, 0, -1]}>
        <mesh geometry={geos.sphere} material={mats.globe} />
        <group ref={refs.rings}>
          <mesh geometry={geos.ring} material={mats.ring} scale={1.05} />
          <mesh geometry={geos.ring} material={mats.ringDash} scale={1.25} />
          <mesh geometry={geos.ring} material={mats.ring} scale={1.45} />
        </group>
      </group>
      <group ref={refs.cluster} position={[0, 0, 0]}>
        <points geometry={geos.nodes} material={mats.nodes} frustumCulled={false} />
        <lineSegments geometry={geos.links} material={mats.links} frustumCulled={false} />
      </group>
      <group ref={refs.stars}>
        <points geometry={geos.stars} material={mats.stars} frustumCulled={false} />
        <lineSegments geometry={geos.loops} material={mats.loops} frustumCulled={false} />
      </group>
      <group ref={refs.pipeline}>
        {layout.dbs.map((d, i) => <mesh key={i} geometry={geos.db} material={mats.db} position={d} />)}
        <lineSegments geometry={geos.pipes} material={mats.pipes} frustumCulled={false} />
        <points geometry={geos.hub} material={mats.hub} frustumCulled={false} />
        {layout.blocks.map((b, i) => <lineSegments key={i} geometry={geos.box} material={mats.box} position={b} />)}
        <mesh ref={refs.laser} geometry={geos.laser} material={mats.laser} position={[3.2, -0.2, -1.2]} />
      </group>
    </>
  );
}

// ---------- prisms: the rewards showroom ----------
function Prisms({ w, count, time }) {
  const group = useRef();
  const { geo, edges, glass, rim, items } = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.42, 0.42, 1.25, 6, 1);
    return {
      geo: g,
      edges: new THREE.EdgesGeometry(g),
      glass: new THREE.MeshPhysicalMaterial({
        color: '#fff4d6', metalness: 0, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.04,
        transparent: true, opacity: 0, depthWrite: false, envMapIntensity: 1.6,
      }),
      rim: new THREE.LineBasicMaterial({ color: '#facc15', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
      items: Array.from({ length: count }, (_, i) => {
        const a = (i / count) * Math.PI * 2 + 0.3;
        return { a, r: 3.3 + (i % 2) * 0.9, y: Math.sin(i * 1.7) * 1.1, s: 0.75 + ((i * 37) % 10) / 22, ph: i * 1.3 };
      }),
    };
  }, [count]);
  useEffect(() => () => { [geo, edges, glass, rim].forEach((o) => o.dispose()); }, [geo, edges, glass, rim]);

  useFrame(() => {
    const f = w.current.prisms;
    show(group.current, f);
    if (!group.current || f <= 0.003) return;
    const t = time();
    glass.opacity = 0.2 * f;
    rim.opacity = 0.85 * f;
    group.current.rotation.y = t * 0.06;
    group.current.children.forEach((m, i) => {
      const it = items[i];
      m.position.set(Math.cos(it.a) * it.r, -0.3 + it.y + Math.sin(t * 0.7 + it.ph) * 0.2, -1 + Math.sin(it.a) * it.r * 0.6);
      m.rotation.set(Math.sin(t * 0.4 + it.ph) * 0.35, t * 0.3 + it.ph, Math.cos(t * 0.3 + it.ph) * 0.2);
      m.scale.setScalar(it.s * (0.6 + 0.4 * f));
    });
  });

  return (
    <group ref={group}>
      {items.map((_, i) => (
        <mesh key={i} geometry={geo} material={glass}>
          <lineSegments geometry={edges} material={rim} />
        </mesh>
      ))}
    </group>
  );
}

function Stage({ scene, low, still }) {
  const { camera, invalidate } = useThree();
  // scene weights (one-hot at rest), the camera pose, and the vault's sale pulse
  const w = useRef({ ...Object.fromEntries(KEYS.map((k) => [k, k === scene ? 1 : 0])), pulse: 0 });
  const cam = useRef({ ...camPose(scene), z: camPose(scene).z + (still ? 0 : 3) });
  const pointer = useRef({ x: lastPointer.x, y: lastPointer.y });
  const time = () => (still ? 6 : sceneTime());
  useShaderWarmup({ timeout: 4 });

  const refs = {
    aura: useRef(), vault: useRef(), terrain: useRef(), ripples: useRef(), scan: useRef(), disc: useRef(), light: useRef(),
  };
  const mats = useMemo(
    () => ({
      aura: glowMaterial(auraFragment),
      vault: new THREE.ShaderMaterial({
        vertexShader: vaultVertex,
        fragmentShader: vaultFragment,
        uniforms: { uFade: { value: 0 }, uTime: { value: 0 }, uPulse: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
      terrain: new THREE.ShaderMaterial({
        vertexShader: terrainVertex,
        fragmentShader: terrainFragment,
        uniforms: { uFade: { value: 0 }, uTime: { value: 0 }, uAmp: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
      ripples: glowMaterial(rippleFragment),
      beam: new THREE.ShaderMaterial({
        vertexShader: beamVertex,
        fragmentShader: beamFragment,
        uniforms: { uFade: { value: 0 }, uTime: { value: 0 }, uScan: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
      disc: glowMaterial(discFragment, {}, { side: THREE.DoubleSide }),
      halo: glowMaterial(haloFragment, { uDash: { value: 0 } }),
      dash: glowMaterial(haloFragment, { uDash: { value: 1 } }),
    }),
    [],
  );
  const geos = useMemo(() => {
    const terrain = new THREE.PlaneGeometry(36, 22, low ? 90 : 180, low ? 56 : 110);
    terrain.rotateX(-Math.PI / 2);
    const ripples = new THREE.PlaneGeometry(32, 32);
    ripples.rotateX(-Math.PI / 2);
    const disc = new THREE.CircleGeometry(2.2, 96);
    disc.rotateX(-Math.PI / 2);
    return {
      aura: new THREE.PlaneGeometry(34, 22),
      grid: new THREE.PlaneGeometry(70, 70),
      terrain,
      ripples,
      beam: new THREE.CylinderGeometry(2.2, 2.2, 5, 96, 1, true),
      disc,
      halo: new THREE.TorusGeometry(3, 0.012, 8, 220),
    };
  }, [low]);
  useEffect(() => () => {
    Object.values(mats).forEach((m) => m.dispose());
    Object.values(geos).forEach((g) => g.dispose());
  }, [mats, geos]);

  // route change: cross-fade the formations and fly the camera to the new pose
  useEffect(() => {
    const target = Object.fromEntries(KEYS.map((k) => [k, k === scene ? 1 : 0]));
    if (still) {
      Object.assign(w.current, target);
      Object.assign(cam.current, camPose(scene));
      invalidate();
      // the environment map is built a couple of frames after mount
      const t = setTimeout(invalidate, 300);
      return () => clearTimeout(t);
    }
    const tl = gsap.timeline();
    tl.to(w.current, { ...target, duration: 1.5, ease: 'power2.inOut' }, 0)
      .to(cam.current, { ...camPose(scene), duration: 1.8, ease: 'power3.inOut' }, 0);
    return () => tl.kill();
  }, [scene, still, invalidate]);

  useFrame((st, dt) => {
    const W = w.current;
    const t = time();
    // the camera: its pose, a small lean towards the pointer, and parallax as the page scrolls
    const p = pointer.current;
    const k = still ? 1 : Math.min(1, dt * 2.5);
    p.x += (lastPointer.x - p.x) * k;
    p.y += (lastPointer.y - p.y) * k;
    const scroll = Math.min(window.scrollY || 0, 4000);
    const c = cam.current;
    camera.position.set(c.x + p.x * 0.6, c.y - p.y * 0.35 - scroll * 0.0009, c.z);
    camera.lookAt(c.lx + p.x * 0.2, c.ly - scroll * 0.0012, c.lz);
    if (refs.light.current) refs.light.current.position.set(p.x * 12, -p.y * 8, 5);

    W.pulse = Math.max(0, W.pulse - dt * 1.4);
    Object.values(mats).forEach((m) => (m.uniforms.uTime.value = t));
    mats.aura.uniforms.uFade.value = W.aura;
    mats.vault.uniforms.uFade.value = W.vault;
    mats.vault.uniforms.uPulse.value = W.pulse;
    mats.terrain.uniforms.uFade.value = W.terrain;
    mats.terrain.uniforms.uAmp.value = W.terrain; // the terrain rises as it appears
    mats.ripples.uniforms.uFade.value = W.ripples;
    mats.beam.uniforms.uFade.value = W.scan;
    mats.beam.uniforms.uScan.value = Math.sin(t * 0.9) * 2;
    mats.disc.uniforms.uFade.value = W.scan;
    mats.halo.uniforms.uFade.value = W.scan;
    mats.dash.uniforms.uFade.value = W.scan * 0.8;
    show(refs.aura.current, W.aura);
    show(refs.vault.current, W.vault);
    show(refs.terrain.current, W.terrain);
    show(refs.ripples.current, W.ripples);
    show(refs.scan.current, W.scan);
    if (refs.disc.current) refs.disc.current.position.y = Math.sin(t * 0.9) * 2;
    const s = refs.scan.current;
    if (s && s.visible) {
      s.children[2].rotation.set(1.25 + Math.sin(t * 0.3) * 0.1, 0, t * 0.25);
      s.children[3].rotation.set(1.1, t * 0.2, -t * 0.4);
      s.children[4].rotation.set(1.5, 0.4, t * 0.15);
    }
  });

  return (
    <>
      {/* metal reflections for the coins and prisms, built after the first frame */}
      <StudioEnvironment defer />
      <ambientLight intensity={0.25} />
      <directionalLight position={[3, 5, 6]} intensity={1.1} color="#fff1c9" />
      <pointLight ref={refs.light} intensity={20} distance={16} color="#ffe7a3" />

      <Motes w={w} count={low ? 1500 : 4200} time={time} />
      <mesh ref={refs.aura} geometry={geos.aura} material={mats.aura} position={[0, 0.4, -9]} />
      <group ref={refs.vault}>
        <mesh geometry={geos.grid} material={mats.vault} position={[0, -2.6, -8]} rotation={[-Math.PI / 2, 0, 0]} />
        <mesh geometry={geos.grid} material={mats.vault} position={[0, 6, -26]} />
      </group>
      <VaultCoins w={w} count={low ? 8 : 14} still={still} />
      <mesh ref={refs.terrain} geometry={geos.terrain} material={mats.terrain} position={[0, -2.2, -7]} />
      <Prisms w={w} count={low ? 5 : 7} time={time} />
      <AdminFormations w={w} low={low} time={time} />
      <mesh ref={refs.ripples} geometry={geos.ripples} material={mats.ripples} position={[0, -2, -6]} />
      <group ref={refs.scan} position={[0, 0, -2]}>
        <mesh geometry={geos.beam} material={mats.beam} />
        <mesh ref={refs.disc} geometry={geos.disc} material={mats.disc} />
        <mesh geometry={geos.halo} material={mats.halo} />
        <mesh geometry={geos.halo} material={mats.dash} scale={1.18} />
        <mesh geometry={geos.halo} material={mats.halo} scale={0.82} />
      </group>
    </>
  );
}

export default function SpatialStage({ scene }) {
  const low = lowPower();
  const still = reducedMotion();
  return (
    <Canvas
      dpr={dprRange()}
      camera={{ fov: 45, position: [0, 0, 12], near: 0.1, far: 90 }}
      gl={{ antialias: !low, alpha: true, powerPreference: 'high-performance' }}
      frameloop={still ? 'demand' : 'always'}
    >
      <Stage scene={scene} low={low} still={still} />
    </Canvas>
  );
}
