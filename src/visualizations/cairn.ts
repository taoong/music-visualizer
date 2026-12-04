/**
 * Cairn — Seven balanced stones sculpted by sound
 *
 * A stack of seven oblate stone-like forms, one per frequency band, rises
 * from the sub-bass (heaviest, widest) to brilliance (lightest, smallest at
 * the peak).  Each stone independently leans and vibrates with its band's
 * amplitude via a spring-damper lean model — the system flows continuously
 * like a CHOP signal; a beat fires a decaying kick impulse on top of that
 * motion.  Custom ShaderMaterial displaces the stone surface along its
 * normal with layered value-noise driven by audio amplitude, so the form
 * itself breathes with the music.  Two-point studio lighting (warm amber key
 * + cool steel fill) keeps the aesthetic restrained and sculptural — no
 * rainbow, no neon glow, no additive blending.
 *
 * Inspired by Andy Goldsworthy "Cairn" (Goodwood Sculpture Park, 2000) and
 * Richard Serra "Prop" (1968) — the idea that balanced mass can embody
 * tension and precarity, here driven by sound rather than gravity alone.
 * https://www.sculpture.org.uk/artists/andy-goldsworthy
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
let vizModeUnsub: (() => void) | null = null;

const NUM_STONES = 7;
const stoneMeshes: THREE.Mesh[] = [];
const stoneMats: THREE.ShaderMaterial[] = [];
const stoneGeoms: THREE.BufferGeometry[] = [];

// Spring-damper lean state per stone
const leanX = new Float32Array(NUM_STONES);
const leanZ = new Float32Array(NUM_STONES);
const leanVX = new Float32Array(NUM_STONES);
const leanVZ = new Float32Array(NUM_STONES);

// Radii from bottom (sub-bass) to top (brilliance)
const STONE_RADII = [2.4, 2.1, 1.85, 1.6, 1.4, 1.2, 1.0] as const;
// Max lean angle (radians) per stone — upper stones lean more dramatically
const MAX_LEAN = [0.10, 0.12, 0.15, 0.18, 0.22, 0.28, 0.38] as const;

let animTime = 0;
let lastBeatIndex = -1;
let beatFlash = 0;
let cameraTheta = 0.3;
let cachedHeight = -1; // cached cairnHeight for detecting slider change

// ── Uniforms shared across all stones ────────────────────────────────────────

// Per-stone uniforms stored in each material, indexed by stone index
function makeUniforms(bandIndex: number) {
  return {
    uTime:      { value: 0.0 },
    uAmp:       { value: 0.0 },    // 0–1 current band amplitude
    uSway:      { value: 0.5 },    // slider: displacement intensity
    uWarmth:    { value: 0.5 },    // slider: key light warmth
    uBeatFlash: { value: 0.0 },    // 0–1, decays after beat
    uStoneIdx:  { value: bandIndex / (NUM_STONES - 1) }, // 0=bottom, 1=top
  };
}

// ── Shaders ───────────────────────────────────────────────────────────────────

const VERTEX_SHADER = /* glsl */`
  uniform float uTime;
  uniform float uAmp;
  uniform float uSway;

  varying vec3 vWorldNormal;

  // Value-noise hash
  float hash3(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yzx + 19.19);
    return fract((p.x + p.y) * p.z);
  }

  // Smooth value noise
  float vnoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash3(i),               hash3(i + vec3(1,0,0)), f.x),
          mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
          mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y),
      f.z) * 2.0 - 1.0;
  }

  void main() {
    vec3 p = position;

    // Two-octave noise displacement along vertex normal
    float n1 = vnoise(p * 2.3 + uTime * 0.55);
    float n2 = vnoise(p * 4.7 + uTime * 0.90) * 0.5;
    float disp = (n1 + n2) * uAmp * uSway * 0.11;
    p += normal * disp;

    vWorldNormal = normalize(mat3(modelMatrix) * normal);

    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */`
  uniform float uWarmth;
  uniform float uBeatFlash;
  uniform float uAmp;
  uniform float uStoneIdx;   // 0=bottom-stone, 1=top-stone

  varying vec3 vWorldNormal;

  void main() {
    vec3 N = normalize(vWorldNormal);

    // Key light — upper right, warm amber ↔ cool daylight
    vec3 keyDir  = normalize(vec3(1.0, 1.6, 0.6));
    float kd     = max(0.0, dot(N, keyDir));
    vec3 keyCol  = mix(vec3(0.80, 0.90, 1.00), vec3(1.00, 0.84, 0.62), uWarmth);

    // Fill light — upper left, always cool steel
    vec3 fillDir = normalize(vec3(-1.0, 0.7, 0.4));
    float fd     = max(0.0, dot(N, fillDir)) * 0.30;
    vec3 fillCol = vec3(0.55, 0.65, 0.88);

    // Rim light — back-below, adds silhouette separation
    vec3 rimDir  = normalize(vec3(0.1, -0.4, -1.0));
    float rd     = max(0.0, dot(N, rimDir)) * 0.15;

    // Stone color: warm charcoal (sub-bass) → cool charcoal (brilliance)
    vec3 stoneBase = mix(vec3(0.21, 0.17, 0.14), vec3(0.14, 0.17, 0.22), uStoneIdx);

    // Combine diffuse
    vec3 ambient = stoneBase * 0.04;
    vec3 diffuse = stoneBase * (kd * keyCol + fd * fillCol + rd * keyCol * 0.4 + ambient);

    // Subtle inner glow when band is loud
    diffuse += stoneBase * uAmp * 0.07;

    // Beat flash: brief brightness surge
    diffuse += vec3(uBeatFlash * 0.07);

    gl_FragColor = vec4(clamp(diffuse, 0.0, 1.0), 1.0);
  }
`;

// ── Geometry helpers ──────────────────────────────────────────────────────────

function buildStoneGeometry(radius: number): THREE.SphereGeometry {
  const segs = isMobile ? 24 : 48;
  const rings = isMobile ? 16 : 32;
  return new THREE.SphereGeometry(radius, segs, rings);
}

// Compute the vertical center position of each stone given the current height slider
function stoneYPositions(cairnHeight: number): number[] {
  const scaleY = 0.25 + cairnHeight * 0.75; // 0.25–1.0
  const positions: number[] = [];
  let yAccum = 0;
  for (let i = 0; i < NUM_STONES; i++) {
    const halfH = STONE_RADII[i] * scaleY;
    yAccum += halfH;
    positions.push(yAccum);
    yAccum += halfH + 0.05; // small gap between stones
  }
  return positions;
}

// ── Setup ─────────────────────────────────────────────────────────────────────

function setup(): void {
  // Overlay canvas — same CSS pattern as neon.ts / gossamer.ts
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  renderer = new THREE.WebGLRenderer({
    canvas: threeCanvas,
    antialias: !isMobile,
    alpha: true,
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.0 : 2.0));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0806); // near-black warm

  camera = new THREE.PerspectiveCamera(
    45,
    window.innerWidth / window.innerHeight,
    0.1,
    200,
  );

  // Build stones
  const initHeight = store.config.cairnHeight ?? 0.5;
  const yPos = stoneYPositions(initHeight);

  for (let i = 0; i < NUM_STONES; i++) {
    const geo = buildStoneGeometry(STONE_RADII[i]);
    stoneGeoms.push(geo);

    const uniforms = makeUniforms(i);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms,
    });
    stoneMats.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, yPos[i], 0);
    const scaleY = 0.25 + initHeight * 0.75;
    mesh.scale.set(1, scaleY, 1);
    scene.add(mesh);
    stoneMeshes.push(mesh);
  }

  cachedHeight = initHeight;

  // Post-processing — subtle bloom for key-light highlights only
  const res = new THREE.Vector2(window.innerWidth, window.innerHeight);
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  if (!isMobile) {
    // Low threshold: only the brightest highlights bloom
    composer.addPass(new UnrealBloomPass(res, 0.35, 0.6, 0.78));
  }
  composer.addPass(new OutputPass());

  // Resize handler
  const onResize = () => {
    if (!renderer || !camera || !composer) return;
    renderer.setSize(window.innerWidth, window.innerHeight);
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    composer.setSize(window.innerWidth, window.innerHeight);
  };
  window.addEventListener('resize', onResize);

  // Hide canvas when switching away from this viz
  vizModeUnsub = store.on('vizModeChange', (mode) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = mode === 'cairn' ? 'block' : 'none';
  });

  initialized = true;
}

// ── Draw ──────────────────────────────────────────────────────────────────────

export function drawCairn(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !camera || !composer) return;

  const dtS = (dt * 0.016667); // convert from normalised frames to seconds
  animTime += dtS;

  const { amps, transients } = getBandAverages(7);
  const cfg = store.config;

  // Beat detection
  const { state } = store;
  const beatInterval = state.beatIntervalSec;
  const playPos = audioEngine.getPlaybackPosition();
  const beatIdx = beatInterval > 0
    ? Math.floor(playPos / beatInterval)
    : lastBeatIndex;
  const isBeat = beatIdx !== lastBeatIndex && beatInterval > 0;
  if (isBeat) lastBeatIndex = beatIdx;

  // Beat flash decays exponentially
  if (isBeat) beatFlash = 1.0;
  beatFlash *= Math.exp(-dtS * 5.0);

  // Update HEIGHT-driven stone positions + scales
  const hSlider = cfg.cairnHeight ?? 0.5;
  if (Math.abs(hSlider - cachedHeight) > 0.001) {
    const yPos = stoneYPositions(hSlider);
    const scaleY = 0.25 + hSlider * 0.75;
    for (let i = 0; i < NUM_STONES; i++) {
      stoneMeshes[i].position.y = yPos[i];
      stoneMeshes[i].scale.set(1, scaleY, 1);
    }
    cachedHeight = hSlider;
  }

  const sway = cfg.cairnSway ?? 0.5;
  const warmth = cfg.cairnWarmth ?? 0.5;

  // Per-stone spring-damper lean + vertex uniforms
  for (let i = 0; i < NUM_STONES; i++) {
    const amp = amps[i] ?? 0;
    const tr = transients[i] ?? 0;
    const maxL = MAX_LEAN[i];

    // Oscillating target lean driven by amplitude + slow Perlin-like drift
    const phase = i * 1.19;
    const tX = amp * sway * maxL * Math.sin(animTime * (0.6 + i * 0.09) + phase);
    const tZ = amp * sway * maxL * Math.cos(animTime * (0.5 + i * 0.07) + phase + 1.4);

    // Beat kick: impulse added to velocity proportional to transient, more for upper stones
    if (isBeat) {
      const kickStrength = tr * sway * maxL * (0.5 + i * 0.1);
      leanVX[i] += kickStrength * (Math.random() - 0.5) * 2;
      leanVZ[i] += kickStrength * (Math.random() - 0.5) * 2;
    }

    // Spring toward target, damped
    const spring = 12.0;
    const damping = 7.0;
    leanVX[i] += (tX - leanX[i]) * spring * dtS - leanVX[i] * damping * dtS;
    leanVZ[i] += (tZ - leanZ[i]) * spring * dtS - leanVZ[i] * damping * dtS;
    leanX[i] += leanVX[i] * dtS;
    leanZ[i] += leanVZ[i] * dtS;

    // Clamp to prevent wild tilting
    const clampL = maxL * 2.5;
    leanX[i] = Math.max(-clampL, Math.min(clampL, leanX[i]));
    leanZ[i] = Math.max(-clampL, Math.min(clampL, leanZ[i]));

    stoneMeshes[i].rotation.set(leanX[i], animTime * 0.03 * (i % 2 === 0 ? 1 : -1), leanZ[i]);

    // Update shader uniforms
    const u = stoneMats[i].uniforms;
    u['uTime'].value = animTime;
    u['uAmp'].value = amp;
    u['uSway'].value = sway;
    u['uWarmth'].value = warmth;
    u['uBeatFlash'].value = isBeat ? Math.min(1, tr * (1 + i * 0.1)) : beatFlash * (0.3 + i * 0.1);
  }

  // Camera slow orbit at low elevation, tracks stack center
  const orbitR = 22;
  cameraTheta += dtS * 0.07; // very slow orbit
  const stackCenter = stoneYPositions(hSlider);
  const lookY = (stackCenter[NUM_STONES - 1] ?? 10) * 0.52;
  camera.position.set(
    Math.sin(cameraTheta) * orbitR,
    lookY + 2.5,
    Math.cos(cameraTheta) * orbitR,
  );
  camera.lookAt(0, lookY, 0);

  composer.render();
}

// ── Reset ─────────────────────────────────────────────────────────────────────

export function resetCairn(): void {
  animTime = 0;
  cameraTheta = 0.3;
  beatFlash = 0;
  lastBeatIndex = -1;
  leanX.fill(0); leanZ.fill(0);
  leanVX.fill(0); leanVZ.fill(0);
}

// ── Dispose ───────────────────────────────────────────────────────────────────

export function disposeCairn(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;

  for (const g of stoneGeoms) g.dispose();
  stoneGeoms.length = 0;
  for (const m of stoneMats) m.dispose();
  stoneMats.length = 0;
  stoneMeshes.length = 0;

  composer?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();

  threeCanvas = null;
  renderer = null;
  scene = null;
  camera = null;
  composer = null;

  animTime = 0;
  cameraTheta = 0.3;
  beatFlash = 0;
  lastBeatIndex = -1;
  cachedHeight = -1;
  leanX.fill(0); leanZ.fill(0);
  leanVX.fill(0); leanVZ.fill(0);

  initialized = false;
}
