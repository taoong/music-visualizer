/**
 * Lucent: audio-reactive fluorescent tube installation in a dark gallery space.
 * 7 glowing tubes (one per frequency band) are arranged in a configurable formation;
 * each tube emits soft colored light that pools on the dark concrete floor and walls;
 * band amplitude drives each tube's emissive brightness and PointLight intensity
 * in a continuous CHOP-style signal flow; beat fires a brief all-tube flash.
 * Near-monochrome palette drifts from cool blue-white fluorescent to warm amber;
 * camera walks slowly through the installation at human height.
 * Inspired by Dan Flavin "monument" for V. Tatlin series (1964–1982, Guggenheim),
 * https://www.guggenheim.org/artwork/1081, and the gallery tradition of using
 * industrial fluorescent tubes as pure light sculpture.
 * Sliders: Formation (tube arrangement — structural), Warmth (cool→warm palette), Glow (bloom)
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

// ── Module state ──────────────────────────────────────────────────────────────

let initialized    = false;
let threeCanvas    : HTMLCanvasElement | null = null;
let renderer       : THREE.WebGLRenderer | null = null;
let scene          : THREE.Scene | null = null;
let camera         : THREE.PerspectiveCamera | null = null;
let composer       : EffectComposer | null = null;
let vizModeUnsub   : (() => void) | null = null;

// Scene objects
let tubeMeshes      : THREE.Mesh[] = [];
let tubeLights      : THREE.PointLight[] = [];
let floor           : THREE.Mesh | null = null;
let backWall        : THREE.Mesh | null = null;
let sideWallL       : THREE.Mesh | null = null;
let sideWallR       : THREE.Mesh | null = null;

// Animation state
let time           = 0;
let cameraAngle    = 0;
let lastBeatIndex  = -1;
let beatFlash      = 0;
let lastFormation  = -1;

// ── Tube color palette ────────────────────────────────────────────────────────
// 7 base hues used when Warmth = 0.5 (neutral).
// Warmth<0.5 shifts cooler (blue), Warmth>0.5 shifts warmer (amber).
// These are all near-white — the hue is subtle, not garish.
const NEUTRAL_HUES = [0.08, 0.12, 0.16, 0.5, 0.60, 0.64, 0.70]; // amber→white→blue

function tubeColor(band: number, warmth: number): THREE.Color {
  // Map warmth 0→1 to a neutral-hue offset: cool shifts blue, warm shifts amber
  const offset = (warmth - 0.5) * 0.25;
  const baseH = NEUTRAL_HUES[band];
  // Pull toward warm (hue ~0.08) or cool (hue ~0.65) based on warmth
  const h = THREE.MathUtils.clamp(baseH - offset, 0.0, 0.85);
  const s = 0.08 + Math.abs(warmth - 0.5) * 0.6;  // more saturated at extremes
  const l = 0.85;
  const c = new THREE.Color();
  c.setHSL(h, s, l);
  return c;
}

// ── Tube arrangement ──────────────────────────────────────────────────────────
// Three formation modes interpolated by the Formation slider:
//   0.0 = corner L-shape (Flavin corner installation)
//   0.5 = diagonal fan (tubes fan out from bottom-left corner)
//   1.0 = vertical grid (tubes in a 3×3 grid on back wall)

type TubePose = { px: number; py: number; pz: number; rx: number; ry: number; rz: number };

function cornerFormation(): TubePose[] {
  // Corner installation: 4 tubes along back wall (vertical), 3 tubes along side wall (also vertical)
  return [
    { px: -2.4, py: 0.0, pz: -4.0, rx: 0, ry: 0, rz: 0 },
    { px: -1.6, py: 0.0, pz: -4.0, rx: 0, ry: 0, rz: 0 },
    { px: -0.8, py: 0.0, pz: -4.0, rx: 0, ry: 0, rz: 0 },
    { px:  0.0, py: 0.0, pz: -4.0, rx: 0, ry: 0, rz: 0 },
    { px: -4.0, py: 0.0, pz: -3.2, rx: 0, ry: Math.PI / 2, rz: 0 },
    { px: -4.0, py: 0.0, pz: -2.4, rx: 0, ry: Math.PI / 2, rz: 0 },
    { px: -4.0, py: 0.0, pz: -1.6, rx: 0, ry: Math.PI / 2, rz: 0 },
  ];
}

function fanFormation(): TubePose[] {
  // Diagonal fan: 7 tubes radiating from a common lower point
  const origin = { px: -3.0, py: -1.6, pz: -3.0 };
  const poses: TubePose[] = [];
  for (let i = 0; i < 7; i++) {
    const t = i / 6;                              // 0..1
    const angle = Math.PI * 0.08 + t * Math.PI * 0.84;  // ~15° to ~165° arc
    // Tube midpoint offset from origin along fan direction
    const len = 1.2 + t * 0.4;
    const px = origin.px + Math.cos(angle) * len;
    const py = origin.py + Math.sin(angle) * len;
    const rz = -(Math.PI / 2 - angle);             // rotate tube to point along fan
    poses.push({ px, py, pz: origin.pz - 0.5 + t * 0.5, rx: 0, ry: 0, rz });
  }
  return poses;
}

function gridFormation(): TubePose[] {
  // Flat grid on back wall: 7 horizontal tubes stacked
  const poses: TubePose[] = [];
  for (let i = 0; i < 7; i++) {
    const y = -1.5 + i * 0.52;
    poses.push({ px: 0, py: y, pz: -4.0, rx: 0, ry: 0, rz: Math.PI / 2 });
  }
  return poses;
}

function lerpPose(a: TubePose, b: TubePose, t: number): TubePose {
  return {
    px: a.px + (b.px - a.px) * t,
    py: a.py + (b.py - a.py) * t,
    pz: a.pz + (b.pz - a.pz) * t,
    rx: a.rx + (b.rx - a.rx) * t,
    ry: a.ry + (b.ry - a.ry) * t,
    rz: a.rz + (b.rz - a.rz) * t,
  };
}

function getFormationPoses(formation: number): TubePose[] {
  const corner = cornerFormation();
  const fan    = fanFormation();
  const grid   = gridFormation();
  return corner.map((_, i) => {
    if (formation <= 0.5) {
      return lerpPose(corner[i], fan[i], formation * 2.0);
    } else {
      return lerpPose(fan[i], grid[i], (formation - 0.5) * 2.0);
    }
  });
}

// ── Scene construction ────────────────────────────────────────────────────────

function buildScene(formation: number, warmth: number): void {
  if (!scene) return;

  // Dispose existing tubes + lights
  for (const m of tubeMeshes) {
    scene.remove(m);
    m.geometry.dispose();
    (m.material as THREE.Material).dispose();
  }
  for (const l of tubeLights) scene.remove(l);
  tubeMeshes = [];
  tubeLights = [];

  const tubeRadius = 0.016;
  const tubeLen    = isMobile ? 1.2 : 1.6;
  const tubeGeo    = new THREE.CylinderGeometry(tubeRadius, tubeRadius, tubeLen, 8, 1);
  const poses      = getFormationPoses(formation);

  for (let i = 0; i < 7; i++) {
    const col = tubeColor(i, warmth);
    const mat = new THREE.MeshStandardMaterial({
      color         : col,
      emissive      : col,
      emissiveIntensity: 0.1,
      roughness     : 0.5,
      metalness     : 0.0,
    });
    const mesh = new THREE.Mesh(tubeGeo, mat);
    const p = poses[i];
    mesh.position.set(p.px, p.py, p.pz);
    mesh.rotation.set(p.rx, p.ry, p.rz);
    scene.add(mesh);
    tubeMeshes.push(mesh);

    // PointLight at tube center
    const light = new THREE.PointLight(col, 0.0, isMobile ? 4 : 6, 2.0);
    light.position.set(p.px, p.py, p.pz);
    scene.add(light);
    tubeLights.push(light);
  }

  lastFormation = formation;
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
  renderer.shadowMap.enabled = false; // point-light shadows are too costly
  renderer.toneMapping        = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace   = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070708);

  const aspect = window.innerWidth / window.innerHeight;
  camera = new THREE.PerspectiveCamera(fovForAspect(50, aspect), aspect, 0.1, 50);

  // ── Floor ──────────────────────────────────────────────────────────────────
  const floorGeo = new THREE.PlaneGeometry(24, 24, 1, 1);
  const floorMat = new THREE.MeshStandardMaterial({
    color    : new THREE.Color(0x0D0C0B),
    roughness: 0.98,
    metalness: 0.0,
  });
  floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -2.0;
  scene.add(floor);

  // ── Back wall ──────────────────────────────────────────────────────────────
  const wallMat = new THREE.MeshStandardMaterial({
    color    : new THREE.Color(0x0F0E0D),
    roughness: 0.97,
    metalness: 0.0,
  });
  const backWallGeo = new THREE.PlaneGeometry(16, 8);
  backWall = new THREE.Mesh(backWallGeo, wallMat.clone());
  backWall.position.set(0, 1.0, -5.0);
  scene.add(backWall);

  // ── Side walls ─────────────────────────────────────────────────────────────
  const sideGeo = new THREE.PlaneGeometry(10, 8);
  sideWallL = new THREE.Mesh(sideGeo, wallMat.clone());
  sideWallL.rotation.y = Math.PI / 2;
  sideWallL.position.set(-5.0, 1.0, 0.0);
  scene.add(sideWallL);

  sideWallR = new THREE.Mesh(sideGeo, wallMat.clone());
  sideWallR.rotation.y = -Math.PI / 2;
  sideWallR.position.set(5.0, 1.0, 0.0);
  scene.add(sideWallR);

  // ── Very dim ambient so the space isn't pure black ─────────────────────────
  scene.add(new THREE.AmbientLight(0x0A0908, 1.0));

  // ── Build tubes ────────────────────────────────────────────────────────────
  buildScene(store.config.lucentFormation, store.config.lucentWarmth);

  // ── Post-processing ────────────────────────────────────────────────────────
  const rp = new RenderPass(scene, camera);
  composer = new EffectComposer(renderer);
  composer.addPass(rp);
  if (!isMobile) {
    const res = new THREE.Vector2(window.innerWidth, window.innerHeight);
    composer.addPass(new UnrealBloomPass(res, 1.0, 0.8, 0.0));
  }
  composer.addPass(new OutputPass());

  vizModeUnsub = store.on('vizModeChange', () => {
    if (store.state.vizMode !== 'lucent') disposeLucent();
  });

  initialized = true;
}

// ── Draw ──────────────────────────────────────────────────────────────────────

export function drawLucent(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !camera || !composer) return;

  const cfg = store.config;
  const { amps } = getBandAverages(7);

  time        += dt * 0.016;
  cameraAngle += dt * 0.016 * 0.018; // very slow orbit

  // ── Rebuild tubes if formation or warmth changed noticeably ───────────────
  const targetFormation = cfg.lucentFormation;
  if (Math.abs(targetFormation - lastFormation) > 0.01) {
    buildScene(targetFormation, cfg.lucentWarmth);
  }

  // ── Beat detection ────────────────────────────────────────────────────────
  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos      = audioEngine.getPlaybackPosition();
    const adjusted = pos - state.beatOffset;
    const beatIdx  = adjusted >= 0 ? Math.floor(adjusted / state.beatIntervalSec) : -1;
    if (beatIdx > lastBeatIndex && beatIdx >= 0) {
      lastBeatIndex = beatIdx;
      beatFlash     = 1.0;
    }
  }
  beatFlash *= Math.pow(0.78, dt);

  // ── Camera — slow human-height orbit with gentle breathing ───────────────
  const orbitRadius = isMobile ? 4.5 : 5.5;
  const camX = Math.sin(cameraAngle) * orbitRadius;
  const camZ = Math.cos(cameraAngle) * orbitRadius - 1.5;
  const camY = 1.4 + Math.sin(time * 0.07) * 0.12;    // gentle vertical drift
  camera.position.set(camX, camY, camZ);
  camera.lookAt(-0.5, 0.0, -2.5);

  // ── Update tube emissive + PointLight intensity ───────────────────────────
  const glowMult = 0.5 + cfg.lucentGlow * 2.5;
  const warmth   = cfg.lucentWarmth;

  for (let i = 0; i < tubeMeshes.length; i++) {
    const amp = amps[Math.min(i, 6)];
    const brightness = amp * 1.8 + beatFlash * 0.6 + 0.04;
    const col = tubeColor(i, warmth);

    const mat = tubeMeshes[i].material as THREE.MeshStandardMaterial;
    mat.emissive.copy(col);
    mat.emissiveIntensity = brightness;
    mat.color.copy(col);

    // PointLight — drives light on surrounding surfaces
    const light    = tubeLights[i];
    light.color.copy(col);
    light.intensity = brightness * glowMult;
  }

  // ── Handle resize ─────────────────────────────────────────────────────────
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (renderer.domElement.width  !== Math.round(w * renderer.getPixelRatio()) ||
      renderer.domElement.height !== Math.round(h * renderer.getPixelRatio())) {
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.fov    = fovForAspect(50, w / h);
    camera.updateProjectionMatrix();
    composer.setSize(w, h);
  }

  composer.render();
}

// ── Reset ─────────────────────────────────────────────────────────────────────

export function resetLucent(): void {
  if (!initialized) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer?.setSize(w, h);
  if (camera) {
    camera.aspect = w / h;
    camera.fov    = fovForAspect(50, w / h);
    camera.updateProjectionMatrix();
  }
  composer?.setSize(w, h);
  time          = 0;
  cameraAngle   = 0;
  lastBeatIndex = -1;
  beatFlash     = 0;
}

// ── Dispose ───────────────────────────────────────────────────────────────────

export function disposeLucent(): void {
  if (!initialized) return;

  vizModeUnsub?.();
  vizModeUnsub = null;

  if (scene) {
    for (const m of tubeMeshes) {
      scene.remove(m);
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    for (const l of tubeLights) scene.remove(l);
    if (floor)     { scene.remove(floor);     floor.geometry.dispose();     (floor.material as THREE.Material).dispose(); }
    if (backWall)  { scene.remove(backWall);  backWall.geometry.dispose();  (backWall.material as THREE.Material).dispose(); }
    if (sideWallL) { scene.remove(sideWallL); sideWallL.geometry.dispose(); (sideWallL.material as THREE.Material).dispose(); }
    if (sideWallR) { scene.remove(sideWallR); sideWallR.geometry.dispose(); (sideWallR.material as THREE.Material).dispose(); }
  }

  composer?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();

  threeCanvas = null;
  renderer    = null;
  scene       = null;
  camera      = null;
  composer    = null;
  tubeMeshes  = [];
  tubeLights  = [];
  floor       = null;
  backWall    = null;
  sideWallL   = null;
  sideWallR   = null;

  time          = 0;
  cameraAngle   = 0;
  lastBeatIndex = -1;
  beatFlash     = 0;
  lastFormation = -1;

  initialized = false;
}
