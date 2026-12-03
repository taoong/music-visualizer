/**
 * Meridians: 7 large toroidal rings like meridian lines on a globe; each ring
 * lies in a distinct vertical plane and rotates continuously around its own
 * world-space axis (Fibonacci-sphere distributed) at CHOP-style audio-reactive
 * speed; rings sweep through each other's volumes creating emergent interference
 * geometry; warm/cool two-point studio lighting with no glow or bloom;
 * beat fires angular velocity kick to camera orbit that decays exponentially.
 * Inspired by Universal Everything "Brilliant Forms" (2016, https://universaleverything.com/projects/brilliant-forms)
 * and historical armillary sphere instruments (George Adams, c. 1760, Science Museum London).
 * sliders: Spread (structural ring spacing 0=concentric gyroscope→1=distributed),
 *          Spin (rotation speed), Shimmer (material polish matte→mirror chrome)
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { store } from '../state/store';
import { getBandAverages, fovForAspect } from './helpers';
import { audioEngine } from '../audio/engine';
import { isMobile } from '../utils/constants';

// ── Module state ──────────────────────────────────────────────────────────────

let initialized    = false;
let threeCanvas    : HTMLCanvasElement | null = null;
let renderer       : THREE.WebGLRenderer | null = null;
let scene          : THREE.Scene | null = null;
let camera         : THREE.PerspectiveCamera | null = null;
let composer       : EffectComposer | null = null;
let vizModeUnsub   : (() => void) | null = null;

let rings          : THREE.Mesh[] = [];
let ringMats       : THREE.MeshStandardMaterial[] = [];

// Pre-computed per-ring orientation data
const RING_COUNT = 7;
let initialQuats : THREE.Quaternion[] = [];  // meridian orientation quaternion
let spinAxes     : THREE.Vector3[] = [];     // world-space spin axis per ring

// Per-ring accumulated rotation angles (start with phase offsets so rings spread visually)
let currentAngles  : number[] = Array.from({ length: RING_COUNT }, (_, i) => i * Math.PI / RING_COUNT);
// CHOP-style smoothed band values
let smoothBands    : number[] = new Array(RING_COUNT).fill(0);

// Camera animation
let time           = 0;
let cameraTheta    = 0;       // azimuth orbit angle
let cameraThetaVel = 0;       // beat kick velocity on orbit
let lastBeatIndex  = -1;

// ── Ring orientation pre-computation ─────────────────────────────────────────

function computeRingData(): void {
  initialQuats = [];
  spinAxes     = [];

  for (let i = 0; i < RING_COUNT; i++) {
    // Initial: rotate torus (which starts in XY plane, normal=Z) around Y-axis
    // to place each ring in a distinct meridian plane at longitude i*2π/7
    const q = new THREE.Quaternion();
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), i * (Math.PI * 2) / RING_COUNT);
    initialQuats.push(q);

    // Spin axis: Fibonacci-sphere distribution on the upper hemisphere.
    // This gives axes ranging from vertical (i=0) to near-horizontal (i=6),
    // ensuring each ring moves through 3D space differently.
    const t   = i / (RING_COUNT - 1);            // 0 → 1
    const inc = Math.acos(1 - t);                 // inclination 0 → π/2
    const azi = i * 2.3999632;                    // golden angle ≈ 137.508° in radians
    spinAxes.push(new THREE.Vector3(
      Math.sin(inc) * Math.cos(azi),
      Math.cos(inc),
      Math.sin(inc) * Math.sin(azi)
    ).normalize());
  }
}

// ── Scene construction ────────────────────────────────────────────────────────

function buildRings(): void {
  if (!scene) return;

  for (const r of rings) { scene.remove(r); r.geometry.dispose(); }
  for (const m of ringMats) m.dispose();
  rings    = [];
  ringMats = [];

  const radius  = isMobile ? 5.0 : 7.0;
  const tube    = isMobile ? 0.17 : 0.24;
  const radSeg  = isMobile ? 20   : 40;
  const tubeSeg = isMobile ? 48   : 96;

  const shimmer   = store.config.meridianShimmer;
  const roughness = 0.44 - shimmer * 0.40;   // 0.44 matte → 0.04 mirror

  for (let i = 0; i < RING_COUNT; i++) {
    const geo = new THREE.TorusGeometry(radius, tube, radSeg, tubeSeg);
    const mat = new THREE.MeshStandardMaterial({
      color    : new THREE.Color(0xC8CDD8),  // cool silver
      metalness: 0.80,
      roughness: roughness,
    });
    const mesh = new THREE.Mesh(geo, mat);
    scene.add(mesh);
    rings.push(mesh);
    ringMats.push(mat);
  }
}

function setup(): void {
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  const dpr = isMobile ? 1.0 : Math.min(window.devicePixelRatio, 2);

  renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: !isMobile, alpha: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping        = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace   = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060810);  // very dark navy

  const aspect = window.innerWidth / window.innerHeight;
  camera = new THREE.PerspectiveCamera(fovForAspect(45, aspect), aspect, 0.1, 200);
  camera.position.set(0, 5, 24);
  camera.lookAt(0, 0, 0);

  // ── Warm key light from upper-left ────────────────────────────────────────
  const keyLight = new THREE.DirectionalLight(0xFFD6A5, 2.8);
  keyLight.position.set(-7, 10, 9);
  scene.add(keyLight);

  // ── Cool fill from lower-right-back ───────────────────────────────────────
  const fillLight = new THREE.DirectionalLight(0x8090C0, 0.75);
  fillLight.position.set(9, -4, -7);
  scene.add(fillLight);

  // ── Minimal ambient so deep shadow isn't pure black ───────────────────────
  scene.add(new THREE.AmbientLight(0x0E1218, 1.0));

  // ── Post-processing: colour space only, no bloom ─────────────────────────
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new OutputPass());

  computeRingData();
  buildRings();

  vizModeUnsub = store.on('vizModeChange', () => {
    if (store.state.vizMode !== 'meridians') disposeMeridians();
  });

  initialized = true;
}

// ── Draw ──────────────────────────────────────────────────────────────────────

export function drawMeridians(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !camera || !composer || rings.length === 0) return;

  const cfg  = store.config;
  const { amps } = getBandAverages(7);

  time += dt * 0.016;

  // ── CHOP-style band smoothing ─────────────────────────────────────────────
  const lerpRate = 0.07 * dt;
  for (let i = 0; i < RING_COUNT; i++) {
    smoothBands[i] += (amps[i] - smoothBands[i]) * lerpRate;
  }

  // ── Beat detection: camera orbit velocity kick ────────────────────────────
  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos      = audioEngine.getPlaybackPosition();
    const adjusted = pos - state.beatOffset;
    const beatIdx  = adjusted >= 0 ? Math.floor(adjusted / state.beatIntervalSec) : -1;
    if (beatIdx > lastBeatIndex && beatIdx >= 0) {
      lastBeatIndex  = beatIdx;
      cameraThetaVel += 0.07;   // gentle kick forward in orbit
    }
  }

  // ── Camera orbit: slow continuous drift + beat impulse ────────────────────
  const driftRate  = 0.00014 * (0.4 + cfg.meridianSpin * 1.6);
  cameraThetaVel  *= Math.pow(0.91, dt);
  cameraTheta     += (driftRate + cameraThetaVel * 0.016) * dt;

  const elevPhase = time * 0.065;
  const camElev   = 4.0 + Math.sin(elevPhase) * 5.5;
  const camR      = 24;
  camera.position.set(
    Math.sin(cameraTheta) * camR,
    camElev,
    Math.cos(cameraTheta) * camR
  );
  camera.lookAt(0, 0, 0);

  // ── Material shimmer: live roughness update ───────────────────────────────
  const roughTarget = 0.44 - cfg.meridianShimmer * 0.40;
  for (const mat of ringMats) {
    mat.roughness += (roughTarget - mat.roughness) * 0.08;
  }

  // ── Ring positions: Spread = structural scatter along spin axis ───────────
  const spread = cfg.meridianSpread;
  for (let i = 0; i < RING_COUNT; i++) {
    const tx = spinAxes[i].x * spread * 5.5;
    const ty = spinAxes[i].y * spread * 5.5;
    const tz = spinAxes[i].z * spread * 5.5;
    rings[i].position.x += (tx - rings[i].position.x) * 0.07 * dt;
    rings[i].position.y += (ty - rings[i].position.y) * 0.07 * dt;
    rings[i].position.z += (tz - rings[i].position.z) * 0.07 * dt;
  }

  // ── Ring rotations: CHOP-style continuous spin on individual world axes ───
  const spinScale = 0.0007 * (0.08 + cfg.meridianSpin * 1.9);
  for (let i = 0; i < RING_COUNT; i++) {
    // Each ring has a unique base speed even at silence so they never freeze
    const baseSpeed = 0.00012 * (1 + i * 0.25);
    currentAngles[i] += (spinScale * smoothBands[i] + baseSpeed) * dt;

    // Set to meridian orientation, then rotate around its world-space spin axis
    // by the total accumulated angle. Using rotateOnWorldAxis which premultiplies
    // the spin quaternion in world space: spinQuat * initialQuat.
    rings[i].quaternion.copy(initialQuats[i]);
    rings[i].rotateOnWorldAxis(spinAxes[i], currentAngles[i]);
  }

  // ── Resize handling ───────────────────────────────────────────────────────
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (renderer.domElement.width  !== Math.round(w * renderer.getPixelRatio()) ||
      renderer.domElement.height !== Math.round(h * renderer.getPixelRatio())) {
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.fov    = fovForAspect(45, w / h);
    camera.updateProjectionMatrix();
    composer.setSize(w, h);
  }

  composer.render();
}

// ── Reset ─────────────────────────────────────────────────────────────────────

export function resetMeridians(): void {
  if (!initialized) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer?.setSize(w, h);
  if (camera) {
    camera.aspect = w / h;
    camera.fov    = fovForAspect(45, w / h);
    camera.updateProjectionMatrix();
  }
  composer?.setSize(w, h);
  time           = 0;
  lastBeatIndex  = -1;
  cameraTheta    = 0;
  cameraThetaVel = 0;
  currentAngles  = Array.from({ length: RING_COUNT }, (_, i) => i * Math.PI / RING_COUNT);
  smoothBands.fill(0);
}

// ── Dispose ───────────────────────────────────────────────────────────────────

export function disposeMeridians(): void {
  if (!initialized) return;

  vizModeUnsub?.();
  vizModeUnsub = null;

  if (scene) {
    for (const r of rings) { scene.remove(r); r.geometry.dispose(); }
  }
  for (const m of ringMats) m.dispose();

  composer?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();

  threeCanvas    = null;
  renderer       = null;
  scene          = null;
  camera         = null;
  composer       = null;
  rings          = [];
  ringMats       = [];
  initialQuats   = [];
  spinAxes       = [];
  currentAngles  = Array.from({ length: RING_COUNT }, (_, i) => i * Math.PI / RING_COUNT);
  smoothBands    = new Array(RING_COUNT).fill(0);
  time           = 0;
  lastBeatIndex  = -1;
  cameraTheta    = 0;
  cameraThetaVel = 0;

  initialized    = false;
}
