/**
 * Argent — Three.js WebGL overlay visualization
 * 7 brushed-steel torus rings float above a polished obsidian floor; THREE.Reflector
 * renders real-time planar reflections so each ring and its mirror image react together.
 * Inspired by Anish Kapoor "Sky Mirror" (2001) and Richard Serra reflective-steel
 * plate installations — drama from reflection and material, not glow.
 * https://anishkapoor.com/285/sky-mirror-new-york
 *
 * Sliders:
 *   Arc      – structural: 0=tight cluster, 1=spread wide arc
 *   Tilt     – audio tilt-amplitude sensitivity
 *   Polish   – material: 0=matte brushed, 1=mirror chrome
 */
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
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

// Scene objects
let floorReflector : Reflector | null = null;
let ringMeshes     : THREE.Mesh[] = [];
let ringMats       : THREE.MeshStandardMaterial[] = [];
let keyLight       : THREE.DirectionalLight | null = null;
let fillLight      : THREE.DirectionalLight | null = null;
let rimLight       : THREE.DirectionalLight | null = null;

// Camera animation
let camTheta     = 0;      // current orbit angle
let camThetaVel  = 0;      // extra velocity from beat kick
let lastBeatIdx  = -1;

// Per-ring smooth state: tilt X and tilt Z driven by audio
const ringTiltX  = new Float32Array(7);
const ringTiltZ  = new Float32Array(7);
const ringHeight = new Float32Array(7);  // Y position above floor

// Ring base positions in XZ (arc arrangement, determined by Arc slider)
const ringBaseX  = new Float32Array(7);
const ringBaseZ  = new Float32Array(7);

// Floor Reflector geometry (large plane)
const FLOOR_SIZE    = 80;
const FLOOR_Y       = 0;
const BASE_Y        = 3.0;    // ring hover height base
const HEIGHT_SPREAD = 2.5;   // extra variation in Y when Arc=1

// FOV tuning
const BASE_FOV = 38;

// ── Build env map from two lights (for IBL on metallic rings) ─────────────────

function buildEnvTexture(gl: THREE.WebGLRenderer): THREE.Texture {
  const gen = new THREE.PMREMGenerator(gl);
  gen.compileEquirectangularShader();
  const rt = gen.fromScene(new RoomEnvironment(), 0.04);
  gen.dispose();
  return rt.texture;
}

// ── Setup ─────────────────────────────────────────────────────────────────────

function setup(): void {
  // Overlay canvas
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: !isMobile, alpha: false });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.0 : 2.0));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !isMobile;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0a0c);
  scene.fog = new THREE.Fog(0x0a0a0c, 40, 80);

  const aspect = window.innerWidth / window.innerHeight;
  camera = new THREE.PerspectiveCamera(fovForAspect(BASE_FOV, aspect), aspect, 0.1, 200);

  // Environment for IBL reflections on metallic surfaces
  const envTex = buildEnvTexture(renderer);
  scene.environment = envTex;

  // ── Lighting: 2-point studio rig ──────────────────────────────────────────
  // Warm amber key (top-right)
  keyLight = new THREE.DirectionalLight(0xffd080, 2.4);
  keyLight.position.set(12, 18, -8);
  keyLight.castShadow = !isMobile;
  if (!isMobile && keyLight.shadow) {
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far  = 60;
    keyLight.shadow.camera.left = -30;
    keyLight.shadow.camera.right = 30;
    keyLight.shadow.camera.top   = 20;
    keyLight.shadow.camera.bottom = -20;
    keyLight.shadow.mapSize.set(1024, 1024);
  }
  scene.add(keyLight);

  // Cool steel fill (front-left)
  fillLight = new THREE.DirectionalLight(0x8090bb, 1.0);
  fillLight.position.set(-10, 6, 14);
  scene.add(fillLight);

  // Cool back rim
  rimLight = new THREE.DirectionalLight(0x607090, 0.6);
  rimLight.position.set(0, 10, -20);
  scene.add(rimLight);

  // Soft ambient
  const ambient = new THREE.AmbientLight(0x404050, 0.3);
  scene.add(ambient);

  // ── Floor Reflector ───────────────────────────────────────────────────────
  const floorGeo = new THREE.CircleGeometry(FLOOR_SIZE / 2, 64);
  floorReflector = new Reflector(floorGeo, {
    color         : 0x101012,
    textureWidth  : isMobile ? 256 : 512,
    textureHeight : isMobile ? 256 : 512,
    clipBias      : 0.003,
    multisample   : isMobile ? 1 : 4,
  });
  floorReflector.rotation.x = -Math.PI / 2;
  floorReflector.position.y = FLOOR_Y;
  floorReflector.receiveShadow = false;  // reflector and shadows conflict
  scene.add(floorReflector);

  // ── Rings ─────────────────────────────────────────────────────────────────
  // Tube radius: outer/inner ratio to give a nice proportional ring
  const torusR  = isMobile ? 1.6 : 2.0;   // ring radius
  const tubeR   = isMobile ? 0.28 : 0.35; // tube cross-section
  const torusSegs = isMobile ? 24 : 48;
  const tubeSegs  = isMobile ? 8  : 16;

  const torusGeo = new THREE.TorusGeometry(torusR, tubeR, tubeSegs, torusSegs);

  // Neutral steel palette: each ring is slightly shifted in hue from cool steel → warm silver
  const ringHues = [210, 200, 195, 190, 200, 205, 215];  // subtle blue-grey range
  const ringLightnesses = [0.65, 0.68, 0.70, 0.72, 0.68, 0.66, 0.64];

  ringMeshes = [];
  ringMats   = [];

  for (let i = 0; i < 7; i++) {
    const h = ringHues[i] / 360;
    const l = ringLightnesses[i];
    // Convert HSL to RGB
    const col = new THREE.Color();
    col.setHSL(h, 0.08, l);  // very low saturation – near grey/steel

    const mat = new THREE.MeshStandardMaterial({
      color      : col,
      metalness  : 0.92,
      roughness  : 0.35,  // slightly brushed – polished override via Polish slider
      envMapIntensity: 1.0,
    });
    ringMats.push(mat);

    const mesh = new THREE.Mesh(torusGeo, mat);
    mesh.castShadow    = !isMobile;
    mesh.receiveShadow = !isMobile;
    scene.add(mesh);
    ringMeshes.push(mesh);
  }

  // Initial ring positions (updated each frame from Arc slider)
  updateRingBasePositions();

  // Set initial heights
  for (let i = 0; i < 7; i++) {
    ringHeight[i] = BASE_Y + computeHeightOffset(i, store.config.argentArc);
    ringMeshes[i].position.set(ringBaseX[i], ringHeight[i], ringBaseZ[i]);
  }

  // ── Post-processing (no bloom – material + reflection is the effect) ───────
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new OutputPass());

  // Initial camera position
  camTheta = 0.3;  // slightly off-axis
  updateCamera();

  // Hide when switching away
  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'argent' ? 'block' : 'none';
  });

  initialized = true;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function computeHeightOffset(i: number, arc: number): number {
  // When arc=1, rings alternate height for visual rhythm
  const phase = (i - 3) / 3;  // -1 to 1
  return arc * HEIGHT_SPREAD * Math.sin(phase * Math.PI * 0.6);
}

function updateRingBasePositions(): void {
  const arc = store.config.argentArc;
  // Spread rings in a gentle arc: arc=0 → tight cluster, arc=1 → wide arc
  const spread = THREE.MathUtils.lerp(2.0, 10.0, arc);
  for (let i = 0; i < 7; i++) {
    const t = (i - 3) / 3;  // -1 to 1
    ringBaseX[i] = t * spread;
    ringBaseZ[i] = arc * -1.5 * Math.abs(t);  // gentle arc curve in Z
  }
}

function updateCamera(): void {
  if (!camera) return;
  const orbitR = 22;
  const orbitY = 7.5;
  camera.position.set(
    Math.sin(camTheta) * orbitR,
    orbitY,
    Math.cos(camTheta) * orbitR,
  );
  camera.lookAt(0, 2.5, 0);
}

// ── Draw ──────────────────────────────────────────────────────────────────────

export function drawArgent(_p: unknown, dt: number): void {
  if (!initialized) setup();

  const { amps }  = getBandAverages(7);
  const { state } = store;

  const arcVal    = store.config.argentArc;
  const tiltAmt   = store.config.argentTilt;
  const polish    = store.config.argentPolish;
  const driftSpd  = 0.0004 + store.config.argentArc * 0.0003;  // arc also slightly varies drift

  // Update arc positions (structural change driven by slider)
  updateRingBasePositions();

  // Material polish: roughness interpolated from 0.5 (matte) to 0.05 (mirror)
  const targetRoughness = THREE.MathUtils.lerp(0.55, 0.04, polish);
  const targetMetalness = THREE.MathUtils.lerp(0.88, 1.0,  polish);

  // Beat detection
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos    = audioEngine.getPlaybackPosition();
    const adj    = pos - state.beatOffset;
    const bidx   = adj >= 0 ? Math.floor(adj / state.beatIntervalSec) : -1;
    if (bidx > lastBeatIdx) {
      lastBeatIdx = bidx;
      // Beat: add a small orbital velocity kick and briefly tighten tilt
      camThetaVel += 0.025 * (Math.random() < 0.5 ? 1 : -1);
    }
  }

  // Camera orbit
  camThetaVel  *= Math.pow(0.90, dt);
  camTheta     += (driftSpd + Math.abs(camThetaVel)) * dt * Math.sign(camThetaVel || 1);
  updateCamera();

  // Update rings
  for (let i = 0; i < 7; i++) {
    const amp   = amps[i] ?? 0;
    const lerpK = 0.12 * dt;

    // Tilt driven continuously by band amplitude
    const targetTX = amp * tiltAmt * 0.7;
    const targetTZ = amp * tiltAmt * 0.5 * Math.sin(i * 0.9);
    ringTiltX[i] += (targetTX - ringTiltX[i]) * lerpK;
    ringTiltZ[i] += (targetTZ - ringTiltZ[i]) * lerpK;

    // Height gently pulses with amplitude
    const targetH  = BASE_Y + computeHeightOffset(i, arcVal) + amp * 0.8;
    ringHeight[i] += (targetH - ringHeight[i]) * 0.08 * dt;

    const mesh = ringMeshes[i];
    mesh.position.set(ringBaseX[i], ringHeight[i], ringBaseZ[i]);
    mesh.rotation.x = ringTiltX[i] + 0.5;  // slight forward tilt to face camera
    mesh.rotation.z = ringTiltZ[i];
    mesh.rotation.y = (i * 0.37 + camTheta * 0.1) % (Math.PI * 2);  // gentle yaw

    // Update material
    const mat = ringMats[i];
    mat.roughness = targetRoughness;
    mat.metalness = targetMetalness;
    // Emissive: very subtle warm catch-light when band is loud
    const emissiveStr = amp * 0.04;
    mat.emissive.setRGB(emissiveStr * 0.9, emissiveStr * 0.7, emissiveStr * 0.4);
  }

  // Adjust key light intensity with overall amplitude
  if (keyLight) {
    const avgAmp = amps.reduce((s, a) => s + a, 0) / 7;
    keyLight.intensity = 2.4 + avgAmp * 0.8;
  }

  composer?.render();
}

// ── Reset ─────────────────────────────────────────────────────────────────────

export function resetArgent(): void {
  if (!initialized) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer?.setSize(w, h);
  if (camera) {
    camera.aspect = w / h;
    camera.fov    = fovForAspect(BASE_FOV, camera.aspect);
    camera.updateProjectionMatrix();
  }
  composer?.setSize(w, h);
}

// ── Dispose ───────────────────────────────────────────────────────────────────

export function disposeArgent(): void {
  if (!initialized) return;

  vizModeUnsub?.();
  vizModeUnsub = null;

  // Rings
  for (const mesh of ringMeshes) {
    mesh.geometry.dispose();
  }
  for (const mat of ringMats) {
    mat.dispose();
  }
  ringMeshes = [];
  ringMats   = [];

  // Floor
  if (floorReflector) {
    floorReflector.geometry.dispose();
    (floorReflector.material as THREE.ShaderMaterial).dispose();
    floorReflector.getRenderTarget().dispose();
    floorReflector = null;
  }

  // Post-processing
  composer?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();

  // Environment
  if (scene?.environment) {
    scene.environment.dispose();
  }

  threeCanvas   = null;
  renderer      = null;
  scene         = null;
  camera        = null;
  composer      = null;
  keyLight      = null;
  fillLight     = null;
  rimLight      = null;

  camTheta    = 0;
  camThetaVel = 0;
  lastBeatIdx = -1;
  ringTiltX.fill(0);
  ringTiltZ.fill(0);
  ringHeight.fill(0);

  initialized = false;
}
