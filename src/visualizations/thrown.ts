/**
 * Thrown — audio-reactive lathe vessel
 *
 * A single spinning vessel (surface of revolution) sits in dark studio space.
 * Nine radius control points define the profile from closed base to open rim;
 * the seven middle points map to the seven audio frequency bands (sub-bass=lower
 * belly, brilliance=rim) so loud bass swells the belly while hi-hats flutter
 * the neck. The profile is evaluated via Catmull-Rom spline over 32 mesh
 * height samples for smooth, organic transitions. A slight three-lobe angular
 * wobble (computed live, not driven by spin angle) makes the vessel look
 * hand-thrown rather than lathe-perfect. Camera orbits counter to the vessel's
 * spin at a low, slightly elevated angle; a single warm amber raking key light
 * and cool steel-blue rim fill create dramatic shadow relief.
 *
 * Palette: near-monochrome dark clay → pale glazed ceramic; no rainbow hues.
 * Beat: decaying spin-velocity kick + brief key-light flash (CHOP-style —
 * the light fades continuously, never cuts state).
 *
 * Inspired by Studio van Broekhoven "Solid Vibration" (2016) — a ceramic series
 * where sound vibrations shape wet clay during 3D printing, encoding music
 * permanently into the vessel's form — and the TouchDesigner Revolve SOP
 * audio-CHOP pattern (derivative.ca/UserGuide/Revolve_SOP).
 *
 * Sliders
 *   Profile     — structural: 0=wide bowl → 1=tall narrow vase (base silhouette)
 *   Plasticity  — audio deformation amplitude (0=subtle ripple → 1=dramatic)
 *   Shimmer     — material: 0=raw dark clay/matt → 1=pale glazed/glossy ceramic
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass }     from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass }     from 'three/addons/postprocessing/OutputPass.js';
import { store }          from '../state/store';
import { getBandAverages, fovForAspect } from './helpers';
import { audioEngine }    from '../audio/engine';
import { isMobile }       from '../utils/constants';

// ── Module state ──────────────────────────────────────────────────────────────

let initialized  = false;
let threeCanvas  : HTMLCanvasElement      | null = null;
let renderer     : THREE.WebGLRenderer    | null = null;
let scene        : THREE.Scene            | null = null;
let camera       : THREE.PerspectiveCamera| null = null;
let composer     : EffectComposer         | null = null;
let vizModeUnsub : (() => void)           | null = null;

let vesselMesh   : THREE.Mesh             | null = null;
let vesselGeo    : THREE.BufferGeometry   | null = null;
let keyLight     : THREE.DirectionalLight | null = null;

let time          = 0;
let camAngle      = 0;
let spinAngle     = 0;
let spinKick      = 0;   // extra spin impulse that decays
let beatKick      = 0;   // camera pull-in that decays
let lightFlash    = 0;   // key-light brightness impulse that decays
let lastBeatIndex = -1;

// ── Profile constants ─────────────────────────────────────────────────────────

// 9 control radii: index 0=base(fixed≈0), 1–7=audio bands, 8=rim
const H_CTRL = 9;

// Bowl base radii (wide, low, open)
const BOWL_RADII = [0.015, 0.22, 0.65, 0.82, 0.78, 0.68, 0.55, 0.60, 0.62] as const;

// Vase base radii (tall, narrow, slightly flared neck)
const VASE_RADII = [0.015, 0.14, 0.32, 0.50, 0.42, 0.26, 0.18, 0.28, 0.30] as const;

// Current and target control radii (smoothly tracked each frame)
let currentRadii = new Float32Array(H_CTRL);
let targetRadii  = new Float32Array(H_CTRL);

// Mesh resolution (mobile reduced)
let N_A = 0;  // angular subdivisions
let N_H = 0;  // height samples

const VESSEL_HEIGHT = 2.4;   // world units, centered at origin
const CAM_RADIUS    = 4.6;

// Reusable colour instances (avoid per-frame allocations)
const COLOR_CLAY  = new THREE.Color(0x1E1308);
const COLOR_GLAZE = new THREE.Color(0xE8DCC8);

// ── Spline helpers ────────────────────────────────────────────────────────────

function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1 +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

/** Evaluate the profile spline at a continuous index t in [0, H_CTRL-1]. */
function evalProfile(radii: Float32Array, t: number): number {
  const i  = Math.min(H_CTRL - 2, Math.max(0, Math.floor(t)));
  const u  = t - i;
  const p0 = radii[Math.max(0, i - 1)] ?? 0;
  const p1 = radii[i]                  ?? 0;
  const p2 = radii[Math.min(H_CTRL - 1, i + 1)] ?? 0;
  const p3 = radii[Math.min(H_CTRL - 1, i + 2)] ?? 0;
  return Math.max(0.005, catmullRom(p0, p1, p2, p3, u));
}

// ── Geometry ──────────────────────────────────────────────────────────────────

/** Build the vessel BufferGeometry with current profile. */
function buildVesselGeo(): THREE.BufferGeometry {
  const nVerts   = N_H * (N_A + 1);
  const positions = new Float32Array(nVerts * 3);
  const uvs       = new Float32Array(nVerts * 2);

  for (let h = 0; h < N_H; h++) {
    const t    = (h / (N_H - 1)) * (H_CTRL - 1);
    const r    = evalProfile(currentRadii, t);
    const yPos = (h / (N_H - 1)) * VESSEL_HEIGHT - VESSEL_HEIGHT * 0.5;
    for (let a = 0; a <= N_A; a++) {
      const theta = (a / N_A) * Math.PI * 2;
      const vi    = (h * (N_A + 1) + a) * 3;
      positions[vi]     = r * Math.cos(theta);
      positions[vi + 1] = yPos;
      positions[vi + 2] = r * Math.sin(theta);
      const ui = (h * (N_A + 1) + a) * 2;
      uvs[ui]     = a / N_A;
      uvs[ui + 1] = h / (N_H - 1);
    }
  }

  // Quad-strip index buffer
  const nFaces  = (N_H - 1) * N_A * 2;
  const indices = new Uint32Array(nFaces * 3);
  let   fi      = 0;
  for (let h = 0; h < N_H - 1; h++) {
    for (let a = 0; a < N_A; a++) {
      const v00 = h       * (N_A + 1) + a;
      const v01 = h       * (N_A + 1) + a + 1;
      const v10 = (h + 1) * (N_A + 1) + a;
      const v11 = (h + 1) * (N_A + 1) + a + 1;
      indices[fi++] = v00; indices[fi++] = v10; indices[fi++] = v01;
      indices[fi++] = v01; indices[fi++] = v10; indices[fi++] = v11;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv',       new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Update vessel vertex positions from currentRadii.
 * Runs every frame; avoids any allocation.
 */
function updateVesselGeo(wobbleAmp: number): void {
  if (!vesselGeo) return;
  const posAttr  = vesselGeo.attributes['position'] as THREE.BufferAttribute;
  const positions = posAttr.array as Float32Array;

  for (let h = 0; h < N_H; h++) {
    const t    = (h / (N_H - 1)) * (H_CTRL - 1);
    const r    = evalProfile(currentRadii, t);
    const yPos = (h / (N_H - 1)) * VESSEL_HEIGHT - VESSEL_HEIGHT * 0.5;

    for (let a = 0; a <= N_A; a++) {
      const theta  = (a / N_A) * Math.PI * 2;
      // Three-lobe hand-thrown wobble — phase locked to world (not vessel spin),
      // so wobble lobes stay fixed while the vessel rotates past them.
      const wobble = 1.0 + Math.sin(theta * 3.0 + h * 0.4 + time * 1.8) * wobbleAmp * 0.09;
      const rw     = r * wobble;
      const vi     = (h * (N_A + 1) + a) * 3;
      positions[vi]     = rw * Math.cos(theta);
      positions[vi + 1] = yPos;
      positions[vi + 2] = rw * Math.sin(theta);
    }
  }

  posAttr.needsUpdate = true;
  vesselGeo.computeVertexNormals();
}

// ── Setup ─────────────────────────────────────────────────────────────────────

function setup(): void {
  N_A = isMobile ? 32 : 64;
  N_H = isMobile ? 16 : 32;

  // Initialise control radii to bowl profile
  for (let i = 0; i < H_CTRL; i++) {
    currentRadii[i] = BOWL_RADII[i] as number;
    targetRadii[i]  = BOWL_RADII[i] as number;
  }

  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  const dpr = isMobile ? 1.0 : Math.min(window.devicePixelRatio, 2);

  renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: !isMobile, alpha: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled  = !isMobile;
  renderer.shadowMap.type     = THREE.PCFSoftShadowMap;
  renderer.toneMapping        = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace   = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0D0B09);

  const aspect = window.innerWidth / window.innerHeight;
  camera = new THREE.PerspectiveCamera(fovForAspect(45, aspect), aspect, 0.1, 50);
  camera.position.set(0, 0.3, CAM_RADIUS);
  camera.lookAt(0, 0, 0);

  // ── Vessel ──────────────────────────────────────────────────────────────────
  vesselGeo  = buildVesselGeo();
  const mat  = new THREE.MeshStandardMaterial({
    color    : COLOR_CLAY.clone(),
    roughness: 0.95,
    metalness: 0.0,
    side     : THREE.FrontSide,
  });
  vesselMesh = new THREE.Mesh(vesselGeo, mat);
  vesselMesh.castShadow    = true;
  vesselMesh.receiveShadow = true;
  scene.add(vesselMesh);

  // ── Floor ───────────────────────────────────────────────────────────────────
  const floorGeo  = new THREE.PlaneGeometry(14, 14);
  const floorMat  = new THREE.MeshStandardMaterial({
    color    : new THREE.Color(0x0A0806),
    roughness: 0.98,
    metalness: 0.0,
  });
  const floor     = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -VESSEL_HEIGHT * 0.5 - 0.01;
  floor.receiveShadow = true;
  scene.add(floor);

  // ── Lighting ─────────────────────────────────────────────────────────────
  // Warm amber key — rakes across the vessel from upper-left-front
  keyLight = new THREE.DirectionalLight(new THREE.Color(1.0, 0.86, 0.60), 3.5);
  keyLight.position.set(-3.5, 5.5, 3.0);
  keyLight.castShadow = true;
  if (keyLight.shadow) {
    const ms = isMobile ? 1024 : 2048;
    keyLight.shadow.mapSize.set(ms, ms);
    keyLight.shadow.camera.near   = 0.5;
    keyLight.shadow.camera.far    = 20;
    keyLight.shadow.camera.left   = -4;
    keyLight.shadow.camera.right  =  4;
    keyLight.shadow.camera.top    =  5;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias          = -0.001;
  }
  scene.add(keyLight);

  // Cool steel-blue rim light — from behind-right at lower height
  const rimLight = new THREE.DirectionalLight(new THREE.Color(0.60, 0.72, 0.90), 0.80);
  rimLight.position.set(4, -1.5, -4);
  scene.add(rimLight);

  // Minimal ambient so deep shadows aren't pure black
  scene.add(new THREE.AmbientLight(new THREE.Color(0.16, 0.13, 0.10), 1.0));

  // ── Post-processing (colour space only — no bloom; drama from geometry) ────
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new OutputPass());

  vizModeUnsub = store.on('vizModeChange', () => {
    if (store.state.vizMode !== 'thrown') disposeThrown();
  });

  initialized = true;
}

// ── Draw ──────────────────────────────────────────────────────────────────────

export function drawThrown(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !camera || !composer || !vesselMesh || !vesselGeo) return;

  const cfg  = store.config;
  const { amps } = getBandAverages(7);

  time += dt * 0.016;   // elapsed seconds

  // ── Target profile from audio + sliders ────────────────────────────────────
  const profileT   = cfg.thrownProfile;
  const plasticity = cfg.thrownPlasticity;

  // Fixed base (tiny foot prevents degenerate normals)
  targetRadii[0] = 0.015;

  // Bands 0–6 drive control radii 1–7
  for (let b = 0; b < 7; b++) {
    const base   = (BOWL_RADII[b + 1] as number) +
                   ((VASE_RADII[b + 1] as number) - (BOWL_RADII[b + 1] as number)) * profileT;
    const maxDef = 0.28 * plasticity;
    targetRadii[b + 1] = Math.max(0.01, base + amps[b] * maxDef);
  }

  // Rim control: largely follows base but with a subtle brilliance accent
  const rimBase  = (BOWL_RADII[8] as number) +
                   ((VASE_RADII[8] as number) - (BOWL_RADII[8] as number)) * profileT;
  targetRadii[8] = Math.max(0.01, rimBase + amps[6] * 0.08 * plasticity);

  // CHOP-style continuous lerp — fast-attack, slow-release
  const lerpRate = Math.min(1, 0.065 * dt);
  for (let i = 0; i < H_CTRL; i++) {
    currentRadii[i] += (targetRadii[i] - currentRadii[i]) * lerpRate;
  }

  // ── Hand-thrown wobble amplitude ───────────────────────────────────────────
  const avgAmp   = amps.reduce((s, a) => s + a, 0) / 7;
  const wobbleAmp = avgAmp * plasticity;

  // ── Update geometry ────────────────────────────────────────────────────────
  updateVesselGeo(wobbleAmp);

  // ── Vessel spin ────────────────────────────────────────────────────────────
  // Base spin + decaying beat kick
  spinKick   *= Math.pow(0.87, dt);
  spinAngle  += (0.28 + spinKick) * 0.016 * dt;   // ~0.28 rad/s base
  vesselMesh.rotation.y = spinAngle;

  // ── Camera orbit — counter to vessel spin for parallax contrast ───────────
  beatKick  *= Math.pow(0.90, dt);
  camAngle  += 0.14 * 0.016 * dt;   // ~0.14 rad/s, one orbit ≈ 45 s
  const camR = CAM_RADIUS - beatKick * 0.6;
  const camY = 0.3 + Math.sin(time * 0.07) * 0.25;
  camera.position.set(
    Math.sin(-camAngle) * camR,
    camY,
    Math.cos(-camAngle) * camR,
  );
  camera.lookAt(0, 0.0, 0);

  // ── Beat detection — spin kick + light flash ─────────────────────────────
  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos      = audioEngine.getPlaybackPosition();
    const adjusted = pos - state.beatOffset;
    const beatIdx  = adjusted >= 0 ? Math.floor(adjusted / state.beatIntervalSec) : -1;
    if (beatIdx > lastBeatIndex && beatIdx >= 0) {
      lastBeatIndex = beatIdx;
      spinKick      = Math.min(spinKick + 1.8, 3.0);
      beatKick      = Math.min(beatKick + 0.5, 1.0);
      lightFlash    = Math.min(lightFlash + 3.0, 5.0);
    }
  }

  // ── Key-light flash decay ─────────────────────────────────────────────────
  lightFlash *= Math.pow(0.86, dt);
  if (keyLight) keyLight.intensity = 3.5 + lightFlash;

  // ── Material shimmer update ────────────────────────────────────────────────
  if (vesselMesh.material) {
    const mat    = vesselMesh.material as THREE.MeshStandardMaterial;
    const shim   = cfg.thrownShimmer;
    mat.color.lerpColors(COLOR_CLAY, COLOR_GLAZE, shim);
    mat.roughness = 0.95 - shim * 0.87;
    mat.metalness = shim * 0.07;
  }

  // ── Handle resize ──────────────────────────────────────────────────────────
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

export function resetThrown(): void {
  if (!initialized) return;
  renderer?.setSize(window.innerWidth, window.innerHeight);
  if (camera) {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.fov    = fovForAspect(45, camera.aspect);
    camera.updateProjectionMatrix();
  }
  composer?.setSize(window.innerWidth, window.innerHeight);
  time          = 0;
  lastBeatIndex = -1;
  spinKick      = 0;
  beatKick      = 0;
  lightFlash    = 0;
}

// ── Dispose ───────────────────────────────────────────────────────────────────

export function disposeThrown(): void {
  if (!initialized) return;

  vizModeUnsub?.();
  vizModeUnsub = null;

  if (scene && vesselMesh) {
    scene.remove(vesselMesh);
    vesselGeo?.dispose();
    (vesselMesh.material as THREE.Material).dispose();
    vesselMesh = null;
    vesselGeo  = null;
  }

  // Dispose all remaining scene children
  if (scene) {
    const children = [...scene.children];
    for (const child of children) {
      scene.remove(child);
      if (child instanceof THREE.Mesh) {
        child.geometry.dispose();
        if (Array.isArray(child.material)) {
          child.material.forEach(m => m.dispose());
        } else {
          (child.material as THREE.Material).dispose();
        }
      }
      if (child instanceof THREE.DirectionalLight && child.shadow?.map) {
        child.shadow.map.dispose();
      }
    }
  }

  composer?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();

  threeCanvas   = null;
  renderer      = null;
  scene         = null;
  camera        = null;
  composer      = null;
  keyLight      = null;
  initialized   = false;
  time          = 0;
  camAngle      = 0;
  spinAngle     = 0;
  spinKick      = 0;
  beatKick      = 0;
  lightFlash    = 0;
  lastBeatIndex = -1;
  currentRadii  = new Float32Array(H_CTRL);
  targetRadii   = new Float32Array(H_CTRL);
}
