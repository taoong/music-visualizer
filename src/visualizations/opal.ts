/**
 * Opal — audio-reactive opalescent sphere
 *
 * A single milky-white sphere deforms with 7 audio-band standing-wave modes and
 * flashes structural colour across its surface as the camera orbits: each domain
 * diffracts a different spectral hue based on the local viewing angle, exactly
 * like precious-opal "fire." Drama comes entirely from material and motion, with
 * no rainbow palette, no neon glow, and no centre-pulse beat reaction.
 *
 * Inspired by Tokujin Yoshioka "Venus – Crystal Nature" (2022, Kyushu National
 * Museum) and his series of crystal/glass light-interaction sculptures.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { store } from '../state/store';
import { getBandAverages } from './helpers';
import { audioEngine } from '../audio/engine';
import { isMobile } from '../utils/constants';

// ── Module state ──────────────────────────────────────────────────────────────

let initialized = false;
let threeCanvas: HTMLCanvasElement | null = null;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let composer: EffectComposer | null = null;
let sphere: THREE.Mesh | null = null;
let opalMat: THREE.ShaderMaterial | null = null;
let keyLight: THREE.DirectionalLight | null = null;
let vizModeUnsub: (() => void) | null = null;

let time = 0;
let lastBeatIndex = -1;
let beatKick = 0;
let cameraTheta = 0;
let cameraPhi = 0;        // altitude angle (radians)
let cameraPhiTarget = 0;  // smoothly chased
const ORBIT_RADIUS = 4.2;

// ── Uniforms ──────────────────────────────────────────────────────────────────

const uTime:     THREE.IUniform<number>   = { value: 0.0 };
const uBands:    THREE.IUniform<number[]> = { value: new Array(7).fill(0) };
const uBeatKick: THREE.IUniform<number>   = { value: 0.0 };
const uFire:     THREE.IUniform<number>   = { value: 0.5 };
const uShimmer:  THREE.IUniform<number>   = { value: 0.5 };
const uForm:     THREE.IUniform<number>   = { value: 0.5 };
const uKeyDir:   THREE.IUniform<THREE.Vector3> = { value: new THREE.Vector3(0.6, 0.8, 0.4).normalize() };

// ── Vertex shader ─────────────────────────────────────────────────────────────
// 7 audio bands each drive a standing-wave vibration mode on the sphere.
// Sub-bass (band 0): long wavelength, slow oscillation.
// Brilliance (band 6): short wavelength, rapid shimmer.

const VERT = /* glsl */`
  uniform float uTime;
  uniform float uBands[7];
  uniform float uBeatKick;
  uniform float uFire;
  uniform float uForm;

  varying vec3 vWorldPos;
  varying vec3 vOrigNorm;  // original sphere normal (== normalize(position) for sphere)

  // 7 unique pole directions — each band's standing wave is centred here
  vec3 poleDir(int i) {
    if (i == 0) return vec3( 1.000,  0.000,  0.000);
    if (i == 1) return vec3(-0.500,  0.866,  0.000);
    if (i == 2) return vec3(-0.500, -0.866,  0.000);
    if (i == 3) return vec3( 0.000,  0.000,  1.000);
    if (i == 4) return vec3( 0.577,  0.577,  0.577);
    if (i == 5) return vec3(-0.577,  0.577, -0.577);
    return          vec3( 0.000, -1.000,  0.000);
  }

  void main() {
    vec3 N = normalize(normal); // unit sphere: normal == position

    float disp = 0.0;
    for (int i = 0; i < 7; i++) {
      float fi     = float(i);
      float dotP   = dot(N, normalize(poleDir(i)));
      // Spatial frequency: low bands = long waves; high bands = short waves
      // uForm enlarges the range: 0 → gentle, 1 → fine-grained
      float sFq    = 1.0 + fi * (0.8 + uForm * 1.8);
      float phase  = dotP * sFq * 3.14159;
      float tFq    = 0.25 + fi * 0.18;
      disp += uBands[i] * sin(phase + uTime * tFq);
    }
    disp = disp * 0.32 * uFire + uBeatKick * 0.22;

    vec3 displaced = position + N * disp;

    vOrigNorm = N;  // pass original normal for opalescence domain lookup
    vWorldPos = (modelMatrix * vec4(displaced, 1.0)).xyz;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

// ── Fragment shader ───────────────────────────────────────────────────────────
// Two-point Phong lighting (warm amber key + cool steel fill).
// Opalescence model: FBM-warped domain normals produce viewing-angle-dependent
// spectral "fire," concentrated at grazing angles via a Fresnel-like factor.

const FRAG = /* glsl */`
  uniform float uTime;
  uniform float uShimmer;
  uniform vec3  uKeyDir;

  varying vec3 vWorldPos;
  varying vec3 vOrigNorm;

  // ── Helpers ────────────────────────────────────────────────────────────────

  // Gradient noise — 1 octave of 3-D value noise
  float hash31(vec3 p) {
    p = fract(p * vec3(443.898, 397.297, 491.187));
    p += dot(p.zxy, p.yxz + 19.19);
    return fract(p.x * p.y);
  }
  float vnoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash31(i),              hash31(i+vec3(1,0,0)), u.x),
          mix(hash31(i+vec3(0,1,0)),  hash31(i+vec3(1,1,0)), u.x), u.y),
      mix(mix(hash31(i+vec3(0,0,1)),  hash31(i+vec3(1,0,1)), u.x),
          mix(hash31(i+vec3(0,1,1)),  hash31(i+vec3(1,1,1)), u.x), u.y), u.z
    );
  }
  // 3-octave FBM
  float fbm(vec3 p) {
    return vnoise(p)*0.5 + vnoise(p*2.1+7.3)*0.25 + vnoise(p*4.3+3.7)*0.125;
  }

  // ── Opalescence ────────────────────────────────────────────────────────────
  // Each surface domain has a slightly perturbed normal (from FBM).
  // The spectral hue shown by that domain depends on the angle between its
  // normal and the camera view direction, mimicking Bragg diffraction.

  vec3 opalFire(vec3 N, vec3 V, vec3 worldPos, float shimmer) {
    // Domain normal: perturb sphere normal with slow FBM drift
    vec3 seed = worldPos * 2.5 + uTime * 0.04;
    float dx = fbm(seed + vec3(0.0, 0.0, 0.0)) * 2.0 - 1.0;
    float dy = fbm(seed + vec3(5.3, 0.0, 0.0)) * 2.0 - 1.0;
    float dz = fbm(seed + vec3(0.0, 2.7, 0.0)) * 2.0 - 1.0;
    vec3 domNorm = normalize(N + vec3(dx, dy, dz) * 0.45);

    // Viewing angle through this domain's grating
    float cosA = clamp(dot(domNorm, V), -1.0, 1.0);

    // Spectral color: three phase-offset sinusoids (R at 0°, G at 120°, B at 240°)
    // opalFreq controls how many full spectral cycles per unit of cos(theta)
    float opalFreq = 6.28318 * 3.5;
    float r = pow(max(0.0, 0.5 + 0.5 * sin(cosA * opalFreq + 0.000)), 2.5);
    float g = pow(max(0.0, 0.5 + 0.5 * sin(cosA * opalFreq + 2.094)), 2.5);
    float b = pow(max(0.0, 0.5 + 0.5 * sin(cosA * opalFreq + 4.189)), 2.5);

    // "Fire" flash: only bright when constructive interference peaks
    float firePeak = max(r, max(g, b));
    float fireStrength = smoothstep(0.3, 1.0, firePeak);

    // Fresnel: opalescence is strongest at grazing angles
    float fresnel = pow(1.0 - abs(dot(N, V)), 1.8);

    // Domain selectivity: not every patch shows fire (like a real opal)
    float domQuality = smoothstep(0.35, 0.72, fbm(seed * 0.6 + 2.1));

    vec3 color = vec3(r, g, b);
    float intensity = fireStrength * (0.4 + fresnel * 1.4) * domQuality * shimmer * 2.8;
    return color * intensity;
  }

  void main() {
    // Accurate per-fragment normal from screen-space derivatives of world position
    vec3 N = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
    // Keep outward-facing
    if (dot(N, normalize(vWorldPos)) < 0.0) N = -N;

    vec3 V = normalize(cameraPosition - vWorldPos);

    // ── Two-point Phong lighting ──────────────────────────────────────────────
    vec3 kDir = normalize(uKeyDir);
    // Fill comes from the opposite-lower direction
    vec3 fDir = normalize(vec3(-kDir.x * 0.7, -kDir.y * 0.3, -kDir.z));

    float kDiff = max(dot(N, kDir), 0.0);
    float fDiff = max(dot(N, fDir), 0.0);

    vec3 kColor = vec3(1.00, 0.84, 0.62); // warm amber key
    vec3 fColor = vec3(0.52, 0.65, 0.82); // cool steel fill

    // Specular — tight highlight on key
    vec3 kRefl  = reflect(-kDir, N);
    float spec  = pow(max(dot(kRefl, V), 0.0), 48.0);

    vec3 ambient = vec3(0.06, 0.055, 0.07);
    vec3 diffuse = kColor * kDiff * 1.1 + fColor * fDiff * 0.45;

    // Base: milky cream — slightly warm
    vec3 baseColor = vec3(0.93, 0.91, 0.88);

    // ── Opalescence ───────────────────────────────────────────────────────────
    vec3 fire = opalFire(N, V, vWorldPos, uShimmer);

    // ── Combine ───────────────────────────────────────────────────────────────
    vec3 lit  = baseColor * (ambient + diffuse) + kColor * spec * 0.6;

    // Fire adds ON TOP of the lit base — it's additional light from diffraction
    vec3 col  = lit + fire;

    // Subtle rim darkening to give depth to the sphere silhouette
    float rim = 1.0 - pow(1.0 - abs(dot(N, V)), 3.0) * 0.4;
    col *= rim;

    gl_FragColor = vec4(col, 1.0);
  }
`;

// ── Setup ─────────────────────────────────────────────────────────────────────

function setup(): void {
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  renderer = new THREE.WebGLRenderer({
    canvas: threeCanvas,
    antialias: !isMobile,
    alpha: false,
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.0 : 2.0));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060508); // near-black with slight warm tint

  camera = new THREE.PerspectiveCamera(
    50,
    window.innerWidth / window.innerHeight,
    0.1,
    100,
  );
  camera.position.set(0, 0, ORBIT_RADIUS);

  // Key light (warm amber, orbits slowly in XZ plane)
  keyLight = new THREE.DirectionalLight(0xffd4a0, 2.2);
  keyLight.position.copy(uKeyDir.value).multiplyScalar(10);
  scene.add(keyLight);

  // Fill light (cool steel blue, opposite side)
  const fillLight = new THREE.DirectionalLight(0x9ab4d4, 0.7);
  fillLight.position.set(-0.6 * 10, -0.3 * 10, -0.4 * 10);
  scene.add(fillLight);

  // Faint ambient
  scene.add(new THREE.AmbientLight(0x0d0b10, 0.5));

  // Sphere — subdivided enough to show smooth organic deformation
  const segs = isMobile ? 48 : 96;
  const geo = new THREE.SphereGeometry(1.5, segs, segs);

  opalMat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uTime:    uTime,
      uBands:   uBands,
      uBeatKick:uBeatKick,
      uFire:    uFire,
      uShimmer: uShimmer,
      uForm:    uForm,
      uKeyDir:  uKeyDir,
    },
    // Three.js built-ins (projectionMatrix, modelViewMatrix, etc.) are injected
    // automatically for ShaderMaterial. cameraPosition needs explicit enable:
    // Three.js r149+ injects cameraPosition by default when you use it in shader.
  });

  sphere = new THREE.Mesh(geo, opalMat);
  scene.add(sphere);

  // Post-processing (desktop only: UnrealBloomPass for subtle iridescent highlights)
  const res = new THREE.Vector2(window.innerWidth, window.innerHeight);
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  if (!isMobile) {
    composer.addPass(new UnrealBloomPass(res, 0.35, 0.6, 0.6));
  }
  composer.addPass(new OutputPass());

  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'opal' ? 'block' : 'none';
  });

  initialized = true;
}

// ── Draw ──────────────────────────────────────────────────────────────────────

export function drawOpal(_p: unknown, dt: number): void {
  if (!initialized) setup();

  time += dt * 0.016;

  const { amps, transients } = getBandAverages(7);
  const overall = amps.reduce((s, v) => s + v, 0) / 7;

  // ── Beat detection ────────────────────────────────────────────────────────
  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos = audioEngine.getPlaybackPosition();
    const adj = pos - state.beatOffset;
    const beatIdx = adj >= 0 ? Math.floor(adj / state.beatIntervalSec) : -1;
    if (beatIdx > lastBeatIndex) {
      lastBeatIndex = beatIdx;
      beatKick = 1.0;
    }
  }

  // Also trigger from transient in any band (for mic mode)
  const maxTransient = Math.max(...transients);
  if (maxTransient > 1.8 && beatKick < 0.5) beatKick = Math.min(1.0, (maxTransient - 1.0) * 0.5);

  // Decay beat kick — exponential
  beatKick *= Math.pow(0.88, dt);

  // ── Update uniforms ───────────────────────────────────────────────────────
  uBands.value    = amps.slice();
  uTime.value     = time;
  uBeatKick.value = beatKick;
  uFire.value     = 0.1 + store.config.opalFire * 0.9;
  uShimmer.value  = 0.05 + store.config.opalShimmer * 0.95;
  uForm.value     = store.config.opalForm;

  // ── Camera orbit ──────────────────────────────────────────────────────────
  if (camera) {
    // Slow continuous azimuth orbit
    cameraTheta += dt * 0.0004;

    // Target altitude: slowly oscillate + beat nudge
    cameraPhiTarget = 0.4 * Math.sin(time * 0.07) + overall * 0.3 + beatKick * 0.15;
    // Smooth chase (decay toward target each frame)
    cameraPhi += (cameraPhiTarget - cameraPhi) * Math.min(1.0, dt * 0.04);

    const radius = ORBIT_RADIUS - overall * 0.4; // bass pulls camera slightly closer
    camera.position.x = Math.sin(cameraTheta) * Math.cos(cameraPhi) * radius;
    camera.position.y = Math.sin(cameraPhi) * radius;
    camera.position.z = Math.cos(cameraTheta) * Math.cos(cameraPhi) * radius;
    camera.lookAt(0, 0, 0);
  }

  // ── Slow sphere rotation (reveals new angles → new iridescent patches) ───
  if (sphere) {
    sphere.rotation.y += dt * 0.0003;
    sphere.rotation.x  = Math.sin(time * 0.11) * 0.08;
  }

  // ── Key light subtly orbits (changing specular highlight angle) ──────────
  if (keyLight) {
    const lx = Math.sin(time * 0.06) * 0.5 + 0.6;
    const lz = Math.cos(time * 0.06) * 0.3 + 0.4;
    const kd = new THREE.Vector3(lx, 0.8, lz).normalize();
    keyLight.position.copy(kd).multiplyScalar(10);
    uKeyDir.value.copy(kd);
    // Subtle intensity modulation with sub-bass
    keyLight.intensity = 2.0 + (amps[0] ?? 0) * 0.6 + beatKick * 0.5;
  }

  if (composer) composer.render();
}

// ── Reset (resize handler) ────────────────────────────────────────────────────

export function resetOpal(): void {
  if (!initialized) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer?.setSize(w, h);
  if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
  composer?.setSize(w, h);
}

// ── Dispose ───────────────────────────────────────────────────────────────────

export function disposeOpal(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;
  sphere?.geometry.dispose();
  opalMat?.dispose();
  composer?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();
  threeCanvas = null; renderer = null; scene = null; camera = null;
  composer = null; sphere = null; opalMat = null; keyLight = null;
  time = 0; lastBeatIndex = -1; beatKick = 0;
  cameraTheta = 0; cameraPhi = 0; cameraPhiTarget = 0;
  initialized = false;
}
