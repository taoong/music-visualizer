/**
 * Foundry: audio-reactive pipe organ facade; 7 ranks of cylindrical metal pipes
 * curve in a horseshoe arc sized by the harmonic series — sub-bass rank tallest
 * and widest, brilliance rank shortest and narrowest, exactly as in a real pipe
 * organ where pipe length ∝ 1/frequency; each pipe is an outer shell (verdigris
 * oxidized copper via MeshStandardMaterial) over an inner cylinder that pulses
 * warm amber emissive light from its open mouth; band amplitude drives inner
 * brightness via CHOP-style continuous lerp; beat fires a brief key-light surge
 * and camera push-in impulse that decays; camera orbits at mid-height on a slow
 * sinusoidal arc so the raking warm spotlight rakes across different pipes over
 * time, revealing surface texture through shadow and highlight; Rank slider
 * controls pipe count per band group (structural); Patina morphs the shell from
 * bright polished brass to deeply oxidized verdigris; Glow drives inner
 * emissive brightness and UnrealBloomPass on desktop.
 * Inspired by the Harrison & Harrison pipe organ at Durham Cathedral (1905,
 * https://www.durhamcathedral.co.uk/worship-and-music/music/the-organs) and
 * the craft aesthetic of historic organ builders photographed by Rene Ramos
 * (https://www.organpipephoto.com/).
 * Keyboard: z
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { store } from '../state/store';
import { getBandAverages, fovForAspect } from './helpers';
import { audioEngine } from '../audio/engine';
import { isMobile } from '../utils/constants';

// ── Module-level state ────────────────────────────────────────────────────────

let initialized    = false;
let threeCanvas    : HTMLCanvasElement | null = null;
let renderer       : THREE.WebGLRenderer | null = null;
let scene          : THREE.Scene | null = null;
let camera         : THREE.PerspectiveCamera | null = null;
let composer       : EffectComposer | null = null;
let vizModeUnsub   : (() => void) | null = null;

// Pipe geometry & materials
let outerMeshes    : THREE.InstancedMesh[] = [];  // one InstancedMesh per rank
let innerMeshes    : THREE.InstancedMesh[] = [];  // inner emissive cylinders
let floorMesh      : THREE.Mesh | null = null;

// Lighting
let keyLight       : THREE.SpotLight | null = null;
let fillLight      : THREE.DirectionalLight | null = null;
let rimLight       : THREE.DirectionalLight | null = null;

// Materials (rebuilt when Patina changes structurally)
let outerMat       : THREE.MeshStandardMaterial | null = null;
let innerMat       : THREE.MeshStandardMaterial | null = null;
let floorMat       : THREE.MeshStandardMaterial | null = null;

// Animation state
let time           = 0;
let lastBeatIndex  = -1;
let beatKick       = 0;    // 0–1, decays each frame
let cameraAngle    = 0;    // radians, slow orbit
let lastRank       = -1;
let lastPatina     = -1;

// Smoothed band amplitudes (CHOP-style target lerp)
const smoothedAmps = new Float32Array(7);

// Per-rank target emissive intensities (driven by smoothed amps)
const emissiveTargets = new Float32Array(7);

// ── Constants ─────────────────────────────────────────────────────────────────

const NUM_BANDS = 7;

// Pipe sizes follow harmonic series: rank 0 (sub-bass) is tallest+widest
// Heights: 8, 6.6, 5.4, 4.5, 3.6, 2.9, 2.4 (each ~0.82× previous)
const PIPE_HEIGHTS = [8.0, 6.6, 5.4, 4.5, 3.6, 2.9, 2.4] as const;
// Radii: 0.42, 0.34, 0.28, 0.23, 0.19, 0.16, 0.13
const PIPE_RADII   = [0.42, 0.34, 0.28, 0.23, 0.19, 0.16, 0.13] as const;

// Arc layout: 7 ranks placed on a horseshoe arc of radius ARC_R
const ARC_RADIUS   = 7.0;
const ARC_START    = -Math.PI * 0.4;  // leftmost rank
const ARC_END      =  Math.PI * 0.4;  // rightmost rank

// Camera sits at this distance from arc center, orbiting slowly
const CAM_DIST     = 11.5;
const CAM_HEIGHT   = 4.5;  // roughly mid-height of tallest pipe

// Brass → verdigris palette: (r,g,b) for each end
const BRASS_COLOR   = new THREE.Color(0xB88A30);
const VERDGRIS_COLOR = new THREE.Color(0x4A7F60);

// ── Geometry builders ─────────────────────────────────────────────────────────

function buildPipeOuter(rank: number, pipeCount: number): THREE.InstancedMesh {
  const h = PIPE_HEIGHTS[rank]!;
  const r = PIPE_RADII[rank]!;
  const segs = isMobile ? 10 : 18;
  const geo  = new THREE.CylinderGeometry(r, r * 1.08, h, segs, 1, false);
  // Translate so the pipe stands on y=0 (bottom at floor level)
  geo.translate(0, h * 0.5, 0);

  const mat = outerMat!.clone();  // clone so each rank can tween independently if needed
  const mesh = new THREE.InstancedMesh(geo, mat, pipeCount);
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  return mesh;
}

function buildPipeInner(rank: number, pipeCount: number): THREE.InstancedMesh {
  const h = PIPE_HEIGHTS[rank]! * 0.9;
  const r = PIPE_RADII[rank]! * 0.65;
  const segs = isMobile ? 8 : 14;
  const geo  = new THREE.CylinderGeometry(r, r, h, segs, 1, false);
  geo.translate(0, h * 0.5 + 0.05, 0);

  const mat = innerMat!.clone();
  const mesh = new THREE.InstancedMesh(geo, mat, pipeCount);
  return mesh;
}

/** Place pipeCount instances in a small sub-arc centred on the given arc position. */
function placePipes(
  outerMesh: THREE.InstancedMesh,
  innerMesh: THREE.InstancedMesh,
  rank: number,
  pipeCount: number,
): void {
  const t = rank / (NUM_BANDS - 1);
  const arcAngle = ARC_START + t * (ARC_END - ARC_START);

  // Sub-arc: spread pipes within ±0.07 rad of their rank's arc position
  const subSpread = 0.07;
  for (let p = 0; p < pipeCount; p++) {
    const subAngle = arcAngle + (pipeCount > 1
      ? ((p / (pipeCount - 1)) - 0.5) * subSpread * 2
      : 0);

    const x = Math.sin(subAngle) * ARC_RADIUS;
    const z = -Math.cos(subAngle) * ARC_RADIUS;

    const dummy = new THREE.Object3D();
    // Rotate each pipe to face the center of the arc (inward tilt 0, they stand vertical)
    dummy.position.set(x, 0, z);
    dummy.rotation.y = subAngle;
    dummy.updateMatrix();
    outerMesh.setMatrixAt(p, dummy.matrix);
    innerMesh.setMatrixAt(p, dummy.matrix);
  }
  outerMesh.instanceMatrix.needsUpdate = true;
  innerMesh.instanceMatrix.needsUpdate = true;
}

// ── Setup ─────────────────────────────────────────────────────────────────────

function buildScene(pipeCount: number, patinaT: number): void {
  if (!scene) return;

  // Remove old pipe meshes
  for (const m of outerMeshes) { m.geometry.dispose(); scene.remove(m); }
  for (const m of innerMeshes) { m.geometry.dispose(); scene.remove(m); }
  outerMeshes = [];
  innerMeshes = [];

  // Rebuild outer material from Patina slider
  if (outerMat) outerMat.dispose();
  const outerColor = BRASS_COLOR.clone().lerp(VERDGRIS_COLOR, patinaT);
  const outerMetalness  = 0.75 - patinaT * 0.30;  // brass = metallic, verdigris = less
  const outerRoughness  = 0.25 + patinaT * 0.65;  // verdigris = much rougher
  outerMat = new THREE.MeshStandardMaterial({
    color: outerColor,
    metalness: outerMetalness,
    roughness: outerRoughness,
  });

  // Inner emissive material (warm amber, intensity controlled per-frame)
  if (innerMat) innerMat.dispose();
  innerMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xFFAA30),
    emissive: new THREE.Color(0xFF8800),
    emissiveIntensity: 0.0,
    metalness: 0.0,
    roughness: 1.0,
    side: THREE.BackSide,
  });

  // Build all 7 ranks
  for (let rank = 0; rank < NUM_BANDS; rank++) {
    const outer = buildPipeOuter(rank, pipeCount);
    const inner = buildPipeInner(rank, pipeCount);
    placePipes(outer, inner, rank, pipeCount);
    scene.add(outer);
    scene.add(inner);
    outerMeshes.push(outer);
    innerMeshes.push(inner);
  }

  lastRank   = pipeCount;
  lastPatina = patinaT;
}

function setup(): void {
  // Overlay canvas
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  // Renderer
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
  renderer.shadowMap.enabled = !isMobile;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // Scene
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0806);
  scene.fog = new THREE.FogExp2(0x0a0806, 0.025);

  // Camera
  const aspect = window.innerWidth / window.innerHeight;
  const fov = fovForAspect(55, aspect);
  camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 100);
  camera.position.set(0, CAM_HEIGHT, CAM_DIST);
  camera.lookAt(0, CAM_HEIGHT * 0.6, 0);

  // ── Lighting ──────────────────────────────────────────────────────────────

  // Warm overhead spot – primary dramatic light
  keyLight = new THREE.SpotLight(0xFFD580, 3.5, 40, Math.PI / 5.5, 0.6, 1.5);
  keyLight.position.set(4, 14, 3);
  keyLight.target.position.set(0, 0, 0);
  keyLight.castShadow = !isMobile;
  if (!isMobile && keyLight.shadow) {
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far  = 40;
  }
  scene.add(keyLight);
  scene.add(keyLight.target);

  // Cool steel fill from camera-right, low angle
  fillLight = new THREE.DirectionalLight(0x8AAAC8, 0.6);
  fillLight.position.set(-8, 2, 8);
  scene.add(fillLight);

  // Cool rim light from behind the arc
  rimLight = new THREE.DirectionalLight(0xC0D8F0, 0.4);
  rimLight.position.set(0, 6, -12);
  scene.add(rimLight);

  // Ambient – very dim, keeps pitch-black from crushing detail
  scene.add(new THREE.AmbientLight(0x1a1410, 0.5));

  // ── Floor plane ──────────────────────────────────────────────────────────

  if (floorMat) floorMat.dispose();
  floorMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x1a1510),
    metalness: 0.1,
    roughness: 0.9,
  });
  const floorGeo = new THREE.PlaneGeometry(32, 32);
  floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = !isMobile;
  scene.add(floorMesh);

  // ── Pipes ─────────────────────────────────────────────────────────────────

  const initRank   = Math.round(store.config.foundryRank * 4) + 1; // 1–5
  const initPatina = store.config.foundryPatina;
  buildScene(initRank, initPatina);

  // ── Post-processing ───────────────────────────────────────────────────────

  const res = new THREE.Vector2(window.innerWidth, window.innerHeight);
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  if (!isMobile) {
    composer.addPass(new UnrealBloomPass(res, 0.3, 0.6, 0.85));
  }
  composer.addPass(new OutputPass());

  // Hide canvas when switching away
  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (threeCanvas) threeCanvas.style.display = data === 'foundry' ? 'block' : 'none';
  });

  initialized = true;
}

// ── Draw ──────────────────────────────────────────────────────────────────────

export function drawFoundry(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !camera || !composer) return;

  time += dt * 0.016;

  const { amps } = getBandAverages(NUM_BANDS);
  const cfg = store.config;

  // CHOP-style: lerp smoothed amps toward raw amps
  const lerpRate = 1.0 - Math.pow(0.08, dt * 0.1);
  for (let i = 0; i < NUM_BANDS; i++) {
    smoothedAmps[i] = smoothedAmps[i]! + (amps[i]! - smoothedAmps[i]!) * lerpRate;
    emissiveTargets[i] = smoothedAmps[i]! * cfg.foundryGlow * 2.5;
  }

  // ── Structural rebuild if Rank or Patina changed ──────────────────────────

  const rankInt  = Math.round(cfg.foundryRank * 4) + 1;  // 1–5
  const patinaT  = cfg.foundryPatina;

  if (rankInt !== lastRank || Math.abs(patinaT - lastPatina) > 0.02) {
    buildScene(rankInt, patinaT);
  }

  // ── Beat detection ────────────────────────────────────────────────────────

  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos      = audioEngine.getPlaybackPosition();
    const adjusted = pos - state.beatOffset;
    const beatIdx  = adjusted >= 0 ? Math.floor(adjusted / state.beatIntervalSec) : -1;
    if (beatIdx > lastBeatIndex) {
      lastBeatIndex = beatIdx;
      beatKick      = 1.0;
    }
  }

  // Decay beat kick (CHOP-style continuous decay)
  beatKick *= Math.pow(0.015, dt * 0.016);

  // ── Update inner emissive materials (one per rank) ────────────────────────

  for (let rank = 0; rank < NUM_BANDS; rank++) {
    const innerMesh = innerMeshes[rank];
    if (!innerMesh) continue;
    const mat = innerMesh.material as THREE.MeshStandardMaterial;
    const targetIntensity = emissiveTargets[rank]! + beatKick * 0.8;
    // Smooth the emissive intensity itself (additional lag for organic feel)
    mat.emissiveIntensity += (targetIntensity - mat.emissiveIntensity) * 0.12 * dt;
  }

  // ── Key-light warmth driven by beat and bass ──────────────────────────────

  if (keyLight) {
    const bassAmp = smoothedAmps[1]!;
    const baseIntensity = 3.0 + bassAmp * 1.5;
    keyLight.intensity += (baseIntensity + beatKick * 2.5 - keyLight.intensity) * 0.08 * dt;

    // Slowly orbit the key-light around the pipes for moving shadows
    const keyOrbit = time * 0.18;
    keyLight.position.set(
      Math.sin(keyOrbit) * 8 + 2,
      14,
      Math.cos(keyOrbit) * 4 + 2,
    );
    keyLight.target.position.set(0, 2, -1);
    keyLight.target.updateMatrixWorld();
  }

  // ── Camera orbit ──────────────────────────────────────────────────────────

  // Slow sinusoidal arc left-right at mid-height
  cameraAngle += dt * 0.0007;
  const camX = Math.sin(cameraAngle * 0.7) * 3.5;
  const camZ = CAM_DIST + Math.cos(cameraAngle * 0.4) * 1.5;
  const camY = CAM_HEIGHT + Math.sin(cameraAngle * 0.5) * 0.6;

  // Beat: brief forward push that decays
  const camZWithKick = camZ - beatKick * 2.0;

  camera.position.set(camX, camY, camZWithKick);
  camera.lookAt(0, CAM_HEIGHT * 0.5, 0);

  // ── Bloom control ─────────────────────────────────────────────────────────

  if (!isMobile && composer.passes.length > 1) {
    const bloom = composer.passes[1] as InstanceType<typeof UnrealBloomPass>;
    if (bloom) {
      bloom.strength = 0.15 + cfg.foundryGlow * 0.6 + beatKick * 0.3;
    }
  }

  composer.render();
}

// ── Reset (resize) ────────────────────────────────────────────────────────────

export function resetFoundry(): void {
  if (!initialized || !renderer || !camera || !composer) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = fovForAspect(55, camera.aspect);
  camera.updateProjectionMatrix();
  composer.setSize(w, h);
}

// ── Dispose ───────────────────────────────────────────────────────────────────

export function disposeFoundry(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;

  for (const m of outerMeshes) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
  for (const m of innerMeshes) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
  outerMeshes = [];
  innerMeshes = [];

  floorMesh?.geometry.dispose();
  floorMat?.dispose();
  outerMat?.dispose();
  innerMat?.dispose();

  composer?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();

  threeCanvas = null;
  renderer    = null;
  scene       = null;
  camera      = null;
  composer    = null;
  keyLight    = null;
  fillLight   = null;
  rimLight    = null;
  floorMesh   = null;
  floorMat    = null;
  outerMat    = null;
  innerMat    = null;

  time          = 0;
  cameraAngle   = 0;
  lastBeatIndex = -1;
  beatKick      = 0;
  lastRank      = -1;
  lastPatina    = -1;
  smoothedAmps.fill(0);
  emissiveTargets.fill(0);

  initialized = false;
}
