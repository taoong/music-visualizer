/**
 * Vane — compass-needle field following audio-reactive attractor orbits
 *
 * A grid of metallic arrowhead vanes (ConeGeometry, 4 radial segments) lies flat
 * in a dark studio space; 7 audio-driven attractor nodes orbit in a heptagonal
 * ring, each pulling every vane toward its direction proportional to band amplitude
 * and inverse-square distance; vanes follow via CHOP-style continuous angle lerp —
 * magnetic-field-like direction patterns emerge as bands rise and fall; warm
 * tungsten key + cool steel fill two-point studio rig; camera orbits at low
 * elevation; beat fires angular impulse that decays naturally; subtle
 * UnrealBloomPass on desktop; mobile guard (16×16 grid, pixel ratio 1);
 * inspired by Reuben Margolin's kinetic wave sculptures
 * (https://www.reuben-margolin.com) and UVA "Momentum"
 * (2016, V&A Museum London, https://uva.co.uk/works/momentum);
 * sliders: Grid (vane spacing — structural: 0=sparse wide field → 1=dense
 * compact), Magnetism (direction-follow speed: 0=lazy drift → 1=snap),
 * Drift (orbit/camera speed); keyboard: F80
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

const GRID_N     = isMobile ? 16 : 32;
const VANE_COUNT = GRID_N * GRID_N;
const TAU        = Math.PI * 2;

// ── Module state ──────────────────────────────────────────────────────────────

let initialized  = false;
let threeCanvas  : HTMLCanvasElement | null = null;
let renderer     : THREE.WebGLRenderer | null = null;
let scene        : THREE.Scene | null = null;
let camera       : THREE.PerspectiveCamera | null = null;
let composer     : EffectComposer | null = null;
let vaneMesh     : THREE.InstancedMesh | null = null;
let vaneMat      : THREE.MeshStandardMaterial | null = null;
let keyLight     : THREE.DirectionalLight | null = null;
let vizModeUnsub : (() => void) | null = null;

const dummy     = new THREE.Object3D();
const vaneAngle = new Float32Array(VANE_COUNT);
const vaneX     = new Float32Array(VANE_COUNT);
const vaneZ     = new Float32Array(VANE_COUNT);
const vaneY     = new Float32Array(VANE_COUNT);

// 7 attractor orbital state
const attrTheta = new Float32Array(7);
const attrPX    = new Float32Array(7);
const attrPZ    = new Float32Array(7);

let camTheta      = 0;
let beatImpulse   = 0;
let lastBeatIndex = -1;
let time          = 0;

// ── Setup ──────────────────────────────────────────────────────────────────────

function setup(): void {
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  const w = window.innerWidth;
  const h = window.innerHeight;

  renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: !isMobile, alpha: false });
  renderer.setSize(w, h);
  renderer.setPixelRatio(isMobile ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color().setRGB(0.022, 0.020, 0.028);
  scene.fog = new THREE.FogExp2(0x06060a, isMobile ? 0.028 : 0.018);

  camera = new THREE.PerspectiveCamera(55, w / h, 0.1, 200);

  // Warm tungsten key light from above-right
  keyLight = new THREE.DirectionalLight(0xffd6a0, 3.0);
  keyLight.position.set(14, 22, 10);
  scene.add(keyLight);

  // Cool steel fill from low angle opposite side
  const fillLight = new THREE.DirectionalLight(0x8090cc, 0.8);
  fillLight.position.set(-10, 5, -7);
  scene.add(fillLight);

  // Soft ambient
  scene.add(new THREE.AmbientLight(0x181620, 0.6));

  // Vane geometry — 4-sided arrowhead cone, tip pointing in +Z when laid flat
  // ConeGeometry default: tip at +Y, base at -Y
  // After rotateX(PI/2): tip moves from +Y to +Z
  const geo = new THREE.ConeGeometry(0.07, 0.6, 4);
  geo.rotateX(Math.PI / 2);

  vaneMat = new THREE.MeshStandardMaterial({
    color    : new THREE.Color(0x1c1a22),
    metalness: 0.72,
    roughness: 0.32,
    emissive : new THREE.Color(0x000000),
  });

  vaneMesh = new THREE.InstancedMesh(geo, vaneMat, VANE_COUNT);
  vaneMesh.frustumCulled = false;
  scene.add(vaneMesh);

  // Desktop bloom — very subtle studio sheen
  if (!isMobile) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.28, 0.5, 0.80));
    composer.addPass(new OutputPass());
  }

  // Init attractor phases spread around ring
  for (let i = 0; i < 7; i++) {
    attrTheta[i] = (i / 7) * TAU;
  }

  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'vane' ? 'block' : 'none';
  });

  initialized = true;
}

// ── Draw ──────────────────────────────────────────────────────────────────────

export function drawVane(_p: unknown, dt: number): void {
  if (!initialized) setup();

  time += dt * 0.016;

  const { amps } = getBandAverages(7);

  const grid      = store.config.vanesGrid      ?? 0.5;
  const magnetism = store.config.vanesMagnetism ?? 0.5;
  const drift     = store.config.vanesDrift     ?? 0.4;

  // Grid spacing: 0=sparse (1.5 units), 1=dense (0.65 units) — structural
  const spacing = 1.5 - grid * 0.85;
  const half    = (GRID_N - 1) * spacing * 0.5;

  // Update vane grid XZ positions each frame (cheap, enables live slider)
  for (let r = 0; r < GRID_N; r++) {
    for (let c = 0; c < GRID_N; c++) {
      const idx  = r * GRID_N + c;
      vaneX[idx] = c * spacing - half;
      vaneZ[idx] = r * spacing - half;
    }
  }

  // Advance attractor orbits (each at slightly different speed)
  const baseOrbit = drift * 0.25 * 0.016;
  for (let ai = 0; ai < 7; ai++) {
    attrTheta[ai] += baseOrbit * (1.0 + ai * 0.18) * dt;
    const rr   = 5.5 + amps[ai] * 1.5; // attractor radius breathes with band
    attrPX[ai] = rr * Math.cos(attrTheta[ai]);
    attrPZ[ai] = rr * Math.sin(attrTheta[ai]);
  }

  // Magnetism → angle lerp speed (frame-rate independent)
  const decayBase  = 0.92 - magnetism * 0.82; // [0.10, 0.92]
  const angleSpeed = 1 - Math.pow(Math.max(0.01, decayBase), dt);

  // Beat detection
  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos      = audioEngine.getPlaybackPosition();
    const adjusted = pos - state.beatOffset;
    const beatIdx  = adjusted >= 0 ? Math.floor(adjusted / state.beatIntervalSec) : -1;
    if (beatIdx > lastBeatIndex) {
      lastBeatIndex = beatIdx;
      beatImpulse  += 1.6;
    }
  }
  beatImpulse *= Math.pow(0.945, dt);

  // Overall amplitude
  let overallAmp = 0;
  for (let bi = 0; bi < 7; bi++) overallAmp += amps[bi];
  overallAmp /= 7;

  // Key light breathes with amplitude
  if (keyLight) keyLight.intensity = 2.5 + overallAmp * 3.0;

  // Subtle warm emissive at high amplitude (not rainbow — just warm glint)
  if (vaneMat) {
    const e = overallAmp * 0.10;
    vaneMat.emissive.setRGB(e * 0.9, e * 0.45, e * 0.12);
  }

  // Vane scale: larger when grid is sparse, smaller when dense
  const vaneScaleBase = 0.78 + (1 - grid) * 0.38;

  // Per-vane update ──────────────────────────────────────────────────────────
  for (let v = 0; v < VANE_COUNT; v++) {
    const vx = vaneX[v];
    const vz = vaneZ[v];

    // Weighted direction toward all attractors
    let wx = 0, wz = 0, totalW = 0;
    for (let ai = 0; ai < 7; ai++) {
      const dx    = attrPX[ai] - vx;
      const dz    = attrPZ[ai] - vz;
      const dist2 = dx * dx + dz * dz;
      const len   = Math.sqrt(dist2 + 0.01);
      const wt    = amps[ai] * (1.0 / (dist2 + 2.0));
      wx    += (dx / len) * wt;
      wz    += (dz / len) * wt;
      totalW += wt;
    }

    // Smooth follow toward target angle
    if (totalW > 0.001) {
      const targetAngle = Math.atan2(wx, wz);
      let dAng = targetAngle - vaneAngle[v];
      // Wrap to [-π, π]
      dAng -= Math.round(dAng / TAU) * TAU;
      vaneAngle[v] += dAng * angleSpeed;
    }

    // Beat: add angular kick (stronger near edges for ripple effect)
    if (beatImpulse > 0.1) {
      const nX   = vx / (half + 0.01);
      const nZ   = vz / (half + 0.01);
      const edge = Math.min(1, Math.sqrt(nX * nX + nZ * nZ) * 0.6);
      vaneAngle[v] += beatImpulse * edge * 0.4 * (Math.random() * 2 - 1);
    }

    // Y height driven by that column's frequency band amplitude
    const colNorm = (vx + half) / (half * 2 + 0.001);
    const bandIdx = Math.min(6, Math.floor(colNorm * 7));
    const bandAmp = amps[Math.max(0, bandIdx)];
    const targetY = bandAmp * 0.55;
    vaneY[v] += (targetY - vaneY[v]) * (1 - Math.pow(0.75, dt));

    // Write instance matrix
    dummy.position.set(vx, vaneY[v], vz);
    dummy.rotation.set(0, vaneAngle[v], 0);
    dummy.scale.setScalar(vaneScaleBase * (0.9 + bandAmp * 0.25));
    dummy.updateMatrix();
    vaneMesh!.setMatrixAt(v, dummy.matrix);
  }
  vaneMesh!.instanceMatrix.needsUpdate = true;

  // Camera slow orbit at low-mid elevation
  camTheta += drift * 0.12 * 0.016 * dt;
  const camRadius = 20 + grid * 8;
  const camY      = 10 + overallAmp * 2.5;
  camera!.position.set(
    camRadius * Math.sin(camTheta),
    camY,
    camRadius * Math.cos(camTheta),
  );
  camera!.lookAt(0, 0, 0);

  if (composer) {
    composer.render();
  } else {
    renderer!.render(scene!, camera!);
  }
}

// ── Reset ──────────────────────────────────────────────────────────────────────

export function resetVane(): void {
  if (!initialized) return;
  const w = window.innerWidth, h = window.innerHeight;
  renderer?.setSize(w, h);
  if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
  composer?.setSize(w, h);
}

// ── Dispose ───────────────────────────────────────────────────────────────────

export function disposeVane(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;
  vaneMesh?.geometry.dispose();
  vaneMat?.dispose();
  composer?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();
  threeCanvas = null;  renderer = null;  scene = null;    camera = null;
  composer = null;     vaneMesh = null;  vaneMat = null;  keyLight = null;
  vaneAngle.fill(0);   vaneY.fill(0);
  beatImpulse = 0;     lastBeatIndex = -1;  camTheta = 0;  time = 0;
  initialized = false;
}
