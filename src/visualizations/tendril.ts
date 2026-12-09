/**
 * Tendril: 3D curl-noise field of glowing line segments; N segments scattered
 * in a spherical 3D volume drift and orient themselves along a time-evolving
 * sinusoidal turbulence field; 7 concentric radial zones map frequency bands
 * (sub-bass=inner warm amber → brilliance=outer cool steel-blue); amplitude
 * drives segment brightness and length; Twist morphs orientation from radial
 * spikes to tangled spirals; additive LineSegments with UnrealBloomPass glow;
 * beat fires velocity burst + bloom flash; camera orbits through the cloud at
 * mid-distance with handheld drift; mobile guard (capped segments, reduced
 * bloom, pixel ratio 1); inspired by Sage Jenson (cacheflowe) "Haxademic"
 * real-time audio-reactive curl-noise installation work and TouchDesigner
 * "instanced lines" VJ techniques (https://github.com/cacheflowe/haxademic)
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

// ── Constants ─────────────────────────────────────────────────────────────────

const MAX_SEGS     = isMobile ? 1400 : 3200;
const CLOUD_RADIUS = 7.0;
const BASE_LEN     = 0.5;
const CAM_RADIUS   = 6.0;

// Warm amber → cool steel-blue palette per band (0=sub-bass, 6=brilliance)
const BAND_COLORS: [number, number, number][] = [
  [1.00, 0.60, 0.15], // 0 sub-bass    warm amber
  [1.00, 0.72, 0.30], // 1 bass        amber-gold
  [0.95, 0.88, 0.60], // 2 low-mid     warm straw
  [0.90, 0.90, 0.88], // 3 mid         near white
  [0.70, 0.88, 1.00], // 4 upper-mid   pale blue
  [0.52, 0.78, 1.00], // 5 presence    sky blue
  [0.42, 0.68, 1.00], // 6 brilliance  cool steel blue
];

// ── Module state ──────────────────────────────────────────────────────────────

let initialized    = false;
let threeCanvas    : HTMLCanvasElement | null = null;
let renderer       : THREE.WebGLRenderer | null = null;
let scene          : THREE.Scene | null = null;
let camera         : THREE.PerspectiveCamera | null = null;
let composer       : EffectComposer | null = null;
let bloomPass      : UnrealBloomPass | null = null;
let vizModeUnsub   : (() => void) | null = null;

// Segment data (CPU-side)
interface Seg {
  x: number; y: number; z: number;   // centre position
  vx: number; vy: number; vz: number; // velocity
  band: number;                        // 0-6
  brightness: number;                  // current lerped brightness
}

let segs: Seg[] = [];

// GL buffers
let posArr   : Float32Array | null = null; // MAX_SEGS × 2 × 3
let colArr   : Float32Array | null = null; // MAX_SEGS × 2 × 3
let lineGeom : THREE.BufferGeometry | null = null;
let lineMesh : THREE.LineSegments | null = null;

// Camera / time
let camTheta    = 0;
let camPhi      = 0;
let time        = 0;
let lastBeatIdx = -1;
let beatFlash   = 0; // decays from 1 → 0 after each beat

// ── Turbulence field (sinusoidal fake-curl noise) ─────────────────────────────

function turbX(_x: number, y: number, z: number, t: number): number {
  return Math.sin(0.42 * y + t * 0.28) * Math.cos(0.31 * z + t * 0.09)
       + 0.45 * Math.sin(0.87 * z + 0.63 * y + t * 0.22);
}
function turbY(x: number, _y: number, z: number, t: number): number {
  return Math.sin(0.38 * z + t * 0.33) * Math.cos(0.29 * x + t * 0.17)
       + 0.45 * Math.sin(0.91 * x + 0.59 * z + t * 0.27);
}
function turbZ(x: number, y: number, _z: number, t: number): number {
  return Math.sin(0.35 * x + t * 0.41) * Math.cos(0.37 * y + t * 0.13)
       + 0.45 * Math.sin(0.83 * y + 0.67 * x + t * 0.31);
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function seededRng(seed: number): () => number {
  let s = seed;
  return function () {
    s = (s * 1664525 + 1013904223) & 0xffffffff;
    return (s >>> 0) / 0xffffffff;
  };
}

function randomInSphere(rng: () => number): [number, number, number] {
  let x, y, z;
  do {
    x = rng() * 2 - 1;
    y = rng() * 2 - 1;
    z = rng() * 2 - 1;
  } while (x * x + y * y + z * z > 1);
  return [x * CLOUD_RADIUS, y * CLOUD_RADIUS, z * CLOUD_RADIUS];
}

// ── Initialization ────────────────────────────────────────────────────────────

function buildSegments(): void {
  const rng = seededRng(42);
  segs = [];
  for (let i = 0; i < MAX_SEGS; i++) {
    const [x, y, z] = randomInSphere(rng);
    const r = Math.sqrt(x * x + y * y + z * z);
    const band = Math.min(6, Math.floor((r / CLOUD_RADIUS) * 7));
    segs.push({
      x, y, z,
      vx: (rng() - 0.5) * 0.02,
      vy: (rng() - 0.5) * 0.02,
      vz: (rng() - 0.5) * 0.02,
      band,
      brightness: 0,
    });
  }
}

function setup(): void {
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  renderer = new THREE.WebGLRenderer({
    canvas: threeCanvas,
    antialias: false,
    alpha: true,
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(isMobile ? 1.0 : Math.min(window.devicePixelRatio, 2.0));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000005);

  camera = new THREE.PerspectiveCamera(
    65, window.innerWidth / window.innerHeight, 0.05, 80
  );
  camera.position.set(0, 0, CAM_RADIUS);

  // Allocate segment geometry once
  buildSegments();
  posArr = new Float32Array(MAX_SEGS * 6);
  colArr = new Float32Array(MAX_SEGS * 6);

  lineGeom = new THREE.BufferGeometry();
  lineGeom.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  lineGeom.setAttribute('color',    new THREE.BufferAttribute(colArr, 3));
  lineGeom.setDrawRange(0, MAX_SEGS * 2); // 2 verts per segment

  const lineMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  lineMesh = new THREE.LineSegments(lineGeom, lineMat);
  scene.add(lineMesh);

  // Post-processing
  const res = new THREE.Vector2(window.innerWidth, window.innerHeight);
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(res, 1.4, 0.6, 0.0);
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());

  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'tendril' ? 'block' : 'none';
  });

  initialized = true;
}

// ── Per-frame update ──────────────────────────────────────────────────────────

function update(dt: number, bands: number[]): void {
  if (!posArr || !colArr || !lineGeom) return;

  const cfg   = store.config;
  const flow  = cfg.tendrFlow;    // 0-1
  const twist = cfg.tendrTwist;   // 0-1
  const glow  = cfg.tendrGlow;    // 0-1

  // Active segment count from density slider (structural visual density)
  const density    = cfg.tendrDensity; // 0-1
  const activeCnt  = Math.max(50, Math.floor(MAX_SEGS * (0.1 + density * 0.9)));
  lineGeom.setDrawRange(0, activeCnt * 2);

  const tSpeed = 0.004 + flow * 0.016; // global time scale
  const driftSpeed = 0.4 + flow * 1.6;

  for (let i = 0; i < activeCnt; i++) {
    const seg = segs[i];
    const { x, y, z, band } = seg;

    // Turbulence vector at this position
    const tx = turbX(x, y, z, time);
    const ty = turbY(x, y, z, time);
    const tz = turbZ(x, y, z, time);

    // Update velocity: drift toward turbulence + slight damping
    const push = driftSpeed * dt * 0.001;
    seg.vx = seg.vx * 0.98 + tx * push;
    seg.vy = seg.vy * 0.98 + ty * push;
    seg.vz = seg.vz * 0.98 + tz * push;

    // Move segment
    seg.x += seg.vx * dt;
    seg.y += seg.vy * dt;
    seg.z += seg.vz * dt;

    // Wrap: if beyond cloud radius, teleport to opposite side of sphere
    const r2 = seg.x * seg.x + seg.y * seg.y + seg.z * seg.z;
    if (r2 > CLOUD_RADIUS * CLOUD_RADIUS * 1.1) {
      const rng = seededRng((i * 7919 + Math.floor(time * 100)) & 0xffffff);
      const [nx, ny, nz] = randomInSphere(rng);
      seg.x = nx; seg.y = ny; seg.z = nz;
      seg.vx = (rng() - 0.5) * 0.02;
      seg.vy = (rng() - 0.5) * 0.02;
      seg.vz = (rng() - 0.5) * 0.02;
      // Remap band by new radial position
      const nr = Math.sqrt(nx * nx + ny * ny + nz * nz);
      seg.band = Math.min(6, Math.floor((nr / CLOUD_RADIUS) * 7));
    }

    // Segment direction: mix between radial-outward and turbulence
    const r = Math.sqrt(seg.x * seg.x + seg.y * seg.y + seg.z * seg.z) + 1e-6;
    const radX = seg.x / r, radY = seg.y / r, radZ = seg.z / r;

    // Normalize turbulence
    const tl = Math.sqrt(tx * tx + ty * ty + tz * tz) + 1e-6;
    const tnx = tx / tl, tny = ty / tl, tnz = tz / tl;

    // Lerp: twist=0 → radial, twist=1 → turbulence
    let dx = radX * (1 - twist) + tnx * twist;
    let dy = radY * (1 - twist) + tny * twist;
    let dz = radZ * (1 - twist) + tnz * twist;
    const dl = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6;
    dx /= dl; dy /= dl; dz /= dl;

    // Brightness: lerp current toward band amplitude
    const targetBrightness = bands[band] ?? 0;
    seg.brightness += (targetBrightness - seg.brightness) * Math.min(1, dt * 0.08);

    // Segment half-length driven by brightness
    const halfLen = BASE_LEN * (0.3 + seg.brightness * 0.7) * (0.6 + glow * 0.8);
    const sx = seg.x, sy = seg.y, sz = seg.z;

    // Write start / end to position buffer
    const base = i * 6;
    posArr[base + 0] = sx - dx * halfLen;
    posArr[base + 1] = sy - dy * halfLen;
    posArr[base + 2] = sz - dz * halfLen;
    posArr[base + 3] = sx + dx * halfLen;
    posArr[base + 4] = sy + dy * halfLen;
    posArr[base + 5] = sz + dz * halfLen;

    // Write color (same for both endpoints, brightness-scaled)
    const c   = BAND_COLORS[band];
    const br  = seg.brightness * (0.4 + glow * 0.6) * (1 + beatFlash * 0.6);
    colArr[base + 0] = c[0] * br;
    colArr[base + 1] = c[1] * br;
    colArr[base + 2] = c[2] * br;
    colArr[base + 3] = c[0] * br;
    colArr[base + 4] = c[1] * br;
    colArr[base + 5] = c[2] * br;
  }

  // Clear unused segment slots (beyond activeCnt)
  // (setDrawRange handles this — no extra writing needed)

  // Mark buffers dirty
  (lineGeom.attributes['position'] as THREE.BufferAttribute).needsUpdate = true;
  (lineGeom.attributes['color']    as THREE.BufferAttribute).needsUpdate = true;

  // Camera slow orbit with handheld drift
  camTheta += dt * 0.0007;
  camPhi   += dt * 0.00025;
  const camY  = Math.sin(camPhi) * 2.5;
  const camR  = CAM_RADIUS + Math.sin(time * 0.07) * 1.2 - beatFlash * 0.8;
  if (camera) {
    camera.position.set(
      Math.sin(camTheta) * camR,
      camY,
      Math.cos(camTheta) * camR,
    );
    camera.lookAt(
      Math.sin(camTheta + 0.3) * 0.6,
      camY * 0.3,
      Math.cos(camTheta + 0.3) * 0.6,
    );
  }

  // Bloom
  beatFlash *= Math.pow(0.88, dt);
  if (bloomPass) {
    bloomPass.strength = 0.6 + glow * 1.0 + beatFlash * 0.8;
    bloomPass.threshold = 0.0;
    bloomPass.radius = 0.4 + glow * 0.3;
  }

  time += tSpeed * dt;
}

// ── Public API ────────────────────────────────────────────────────────────────

export function drawTendril(_p: unknown, dt: number): void {
  if (!initialized) setup();

  const { amps }  = getBandAverages(7);

  // Beat detection
  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos      = audioEngine.getPlaybackPosition();
    const adjusted = pos - state.beatOffset;
    const beatIdx  = adjusted >= 0 ? Math.floor(adjusted / state.beatIntervalSec) : -1;
    if (beatIdx > lastBeatIdx) {
      lastBeatIdx = beatIdx;
      beatFlash   = 1.0;
      // Add velocity impulse to all segments
      const impulse = 0.08;
      for (const seg of segs) {
        const r = Math.sqrt(seg.x * seg.x + seg.y * seg.y + seg.z * seg.z) + 1e-6;
        seg.vx += (seg.x / r) * impulse * (Math.random() * 0.5 + 0.5);
        seg.vy += (seg.y / r) * impulse * (Math.random() * 0.5 + 0.5);
        seg.vz += (seg.z / r) * impulse * (Math.random() * 0.5 + 0.5);
      }
    }
  }

  update(dt, amps);

  if (composer) composer.render();
}

export function resetTendril(): void {
  if (!initialized) return;
  const w = window.innerWidth, h = window.innerHeight;
  renderer?.setSize(w, h);
  if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
  composer?.setSize(w, h);
}

export function disposeTendril(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;
  lineGeom?.dispose();
  (lineMesh?.material as THREE.LineBasicMaterial | undefined)?.dispose();
  composer?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();

  threeCanvas = null; renderer = null; scene = null; camera = null;
  composer = null; bloomPass = null; lineMesh = null; lineGeom = null;
  posArr = null; colArr = null; segs = [];

  camTheta = 0; camPhi = 0; time = 0;
  lastBeatIdx = -1; beatFlash = 0;
  initialized = false;
}
