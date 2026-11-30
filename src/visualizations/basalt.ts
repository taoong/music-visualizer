/**
 * Basalt — Three.js WebGL overlay visualization
 *
 * Hexagonal columnar basalt field; a dense grid of dark volcanic hex prism
 * columns rises from a lava-lit floor; 7 column zones (sub-bass=left →
 * brilliance=right) drive height via CHOP-style continuous lerp; warm tungsten
 * sidelight + cool steel fill + orange PointLight from floor cracks driven by
 * bass amplitude and Heat slider; Formation shrinks/grows column radius so the
 * field shifts from sparse columns with wide glowing gaps to tightly-packed
 * basalt; camera orbits at eye level on a slow continuous path; ACESFilmic
 * tone mapping; mobile guard (smaller grid, pixel ratio 1.0, no bloom).
 *
 * Inspiration: Giant's Causeway, Antrim Coast, Ireland (c. 60 Ma basalt intrusion)
 * and teamLab "Forest of Resonating Lamps" (2016, teamLab Planets, Tokyo)
 * https://www.teamlab.art/w/resonatinglamps/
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

// ── Grid constants ────────────────────────────────────────────────────────────

const COLS          = isMobile ? 12 : 24;
const ROWS          = isMobile ? 9 : 17;
const COLUMN_COUNT  = COLS * ROWS;

// Pointy-top hexagon geometry — HEX_RADIUS is the outer circumradius.
// HEX_STEP_X and HEX_STEP_Z set spacing so at column scale=1.0 columns
// have ~0.12-unit gaps between their flat faces.
const HEX_RADIUS    = 0.42;
const HEX_STEP_X    = Math.sqrt(3) * HEX_RADIUS + 0.12; // ≈ 0.848
const HEX_STEP_Z    = 1.5         * HEX_RADIUS + 0.10;  // ≈ 0.730

const BASE_HEIGHT   = 1.4;
const HEIGHT_SCALE  = isMobile ? 6.0 : 11.0;

// ── Module state ──────────────────────────────────────────────────────────────

let initialized    = false;
let threeCanvas    : HTMLCanvasElement | null = null;
let renderer       : THREE.WebGLRenderer | null = null;
let scene          : THREE.Scene | null = null;
let camera         : THREE.PerspectiveCamera | null = null;
let composer       : EffectComposer | null = null;
let columnMesh     : THREE.InstancedMesh | null = null;
let columnMat      : THREE.MeshStandardMaterial | null = null;
let floorMesh      : THREE.Mesh | null = null;
let floorMat       : THREE.MeshStandardMaterial | null = null;
let lavaLight      : THREE.PointLight | null = null;
let vizModeUnsub   : (() => void) | null = null;

// Pre-allocated column state arrays
const colX          = new Float32Array(COLUMN_COUNT);
const colZ          = new Float32Array(COLUMN_COUNT);
const colZone       = new Int32Array(COLUMN_COUNT);   // 0–6
const colHeight     = new Float32Array(COLUMN_COUNT);
const colTarget     = new Float32Array(COLUMN_COUNT);
const dummy         = new THREE.Object3D();

// Camera
let camTheta        = 0;
let camRadius       = 14;

// Beat
let beatImpulse     = 0;
let lastBeatIndex   = -1;

let time            = 0;

// ── Grid initialisation ───────────────────────────────────────────────────────

function initGrid(): void {
  const gridW = (COLS - 1) * HEX_STEP_X;
  const gridD = (ROWS - 1) * HEX_STEP_Z;
  let idx = 0;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      // Pointy-top hex: odd rows offset by half step in x
      const x = c * HEX_STEP_X - gridW * 0.5 + (r % 2 === 1 ? HEX_STEP_X * 0.5 : 0);
      const z = r * HEX_STEP_Z - gridD * 0.5;
      colX[idx] = x;
      colZ[idx] = z;
      // Map x normalised [0,1] to one of 7 frequency bands
      const normX    = (x + gridW * 0.5) / (gridW + HEX_STEP_X); // slight pad
      colZone[idx]   = Math.min(6, Math.floor(normX * 7));
      colHeight[idx] = BASE_HEIGHT;
      colTarget[idx] = BASE_HEIGHT;
      idx++;
    }
  }
}

// ── Setup ─────────────────────────────────────────────────────────────────────

function setup(): void {
  initGrid();

  // Overlay canvas — same CSS pattern as neon.ts / corona.ts
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: !isMobile, alpha: false });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(isMobile ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !isMobile;
  renderer.shadowMap.type    = THREE.PCFSoftShadowMap;

  // Scene
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x08060400); // near-black warm dark
  (scene.background as THREE.Color).setRGB(0.028, 0.022, 0.015);
  scene.fog = new THREE.FogExp2(0, isMobile ? 0.045 : 0.028);
  (scene.fog as THREE.FogExp2).color.setRGB(0.028, 0.022, 0.015);

  // Camera
  camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.1, 150);

  // Warm tungsten key light from one side, slightly above, angle raking across columns
  const keyLight = new THREE.DirectionalLight(0xffe2a0, 2.8);
  keyLight.position.set(15, 22, 6);
  if (!isMobile) {
    keyLight.castShadow              = true;
    keyLight.shadow.mapSize.width    = 1024;
    keyLight.shadow.mapSize.height   = 1024;
    keyLight.shadow.camera.near      = 1;
    keyLight.shadow.camera.far       = 80;
    keyLight.shadow.camera.left      = -28;
    keyLight.shadow.camera.right     = 28;
    keyLight.shadow.camera.top       = 28;
    keyLight.shadow.camera.bottom    = -28;
    keyLight.shadow.bias             = -0.001;
  }
  scene.add(keyLight);

  // Cool steel-blue fill from opposite low angle
  const fillLight = new THREE.DirectionalLight(0x7090bb, 0.55);
  fillLight.position.set(-10, 6, -8);
  scene.add(fillLight);

  // Very dim ambient so deep shadows still show a hint of colour
  scene.add(new THREE.AmbientLight(0x180e08, 0.5));

  // Lava glow — PointLight placed just above the floor
  lavaLight = new THREE.PointLight(0xff4400, 0, 55);
  lavaLight.position.set(0, 0.25, 0);
  scene.add(lavaLight);

  // Column instanced mesh — CylinderGeometry with 6 radial segments = hexagon
  const colGeo = new THREE.CylinderGeometry(HEX_RADIUS, HEX_RADIUS, 1.0, 6, 1, false);
  columnMat = new THREE.MeshStandardMaterial({
    color    : new THREE.Color(0x1e1b17),
    roughness: 0.88,
    metalness: 0.06,
  });
  columnMesh = new THREE.InstancedMesh(colGeo, columnMat, COLUMN_COUNT);
  columnMesh.castShadow    = !isMobile;
  columnMesh.receiveShadow = !isMobile;
  scene.add(columnMesh);

  // Floor — large plane beneath columns, emissive glow driven at runtime
  const floorGeo = new THREE.PlaneGeometry(240, 240);
  floorMat = new THREE.MeshStandardMaterial({
    color            : new THREE.Color(0x0d0905),
    roughness        : 0.96,
    metalness        : 0.0,
    emissive         : new THREE.Color(0xff3300),
    emissiveIntensity: 0,
  });
  floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x    = -Math.PI / 2;
  floorMesh.position.y    = -0.03;
  floorMesh.receiveShadow = !isMobile;
  scene.add(floorMesh);

  // Post-processing (desktop only) — subtle bloom for lava glow bleed
  if (!isMobile) {
    const res = new THREE.Vector2(window.innerWidth, window.innerHeight);
    composer  = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(new UnrealBloomPass(res, 0.45, 0.35, 0.60));
    composer.addPass(new OutputPass());
  }

  // Hide canvas when switching away from this viz
  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'basalt' ? 'block' : 'none';
  });

  initialized = true;
}

// ── Draw ──────────────────────────────────────────────────────────────────────

export function drawBasalt(_p: unknown, dt: number): void {
  if (!initialized) setup();

  time += dt * 0.016;

  const { amps } = getBandAverages(7);

  // Read config
  const formation = store.config.basaltFormation ?? 0.5;
  const heat      = store.config.basaltHeat      ?? 0.5;
  const drift     = store.config.basaltDrift     ?? 0.4;

  // Formation: controls column x/z scale (structural — gap between columns)
  //   0 = 60% of hex radius → wide lava gaps visible
  //   1 = 100% of hex radius → tightly packed basalt
  const colScale = 0.60 + formation * 0.40;

  // Camera radius based on formation (close in = small columns visible,
  // but keep it independent so camera can be in among them)
  camRadius = 10 + formation * 8;   // 10 (formation=0) → 18 (formation=1)

  // Beat detection
  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos      = audioEngine.getPlaybackPosition();
    const adjusted = pos - state.beatOffset;
    const beatIdx  = adjusted >= 0 ? Math.floor(adjusted / state.beatIntervalSec) : -1;
    if (beatIdx > lastBeatIndex) {
      lastBeatIndex = beatIdx;
      beatImpulse += 2.8;
    }
  }
  // Beat impulse decays in ~1 second
  beatImpulse *= Math.pow(0.945, dt);

  // Update column target heights — CHOP-style per-band drive
  for (let i = 0; i < COLUMN_COUNT; i++) {
    const bandAmp   = amps[colZone[i]];
    colTarget[i]    = BASE_HEIGHT + bandAmp * HEIGHT_SCALE + beatImpulse;
    // Faster attack than release for natural ADSR-like envelope
    const isAttack  = colTarget[i] > colHeight[i];
    const lerpRate  = isAttack
      ? 1 - Math.pow(0.28, dt)   // attack  ~72 % per frame
      : 1 - Math.pow(0.70, dt);  // release ~30 % per frame
    colHeight[i] += (colTarget[i] - colHeight[i]) * lerpRate;
  }

  // Write instance matrices — x/z scaled by colScale, y = column height
  for (let i = 0; i < COLUMN_COUNT; i++) {
    const h = Math.max(0.05, colHeight[i]);
    dummy.position.set(colX[i], h * 0.5, colZ[i]);
    dummy.scale.set(colScale, h, colScale);
    dummy.updateMatrix();
    columnMesh!.setMatrixAt(i, dummy.matrix);
  }
  columnMesh!.instanceMatrix.needsUpdate = true;

  // Camera slow orbit at eye level, slight height sway with bass
  camTheta += dt * 0.016 * drift * 0.28;
  const bass     = amps[0] * 0.5 + amps[1] * 0.5;
  const camY     = 2.0 + bass * 0.9;
  camera!.position.set(
    camRadius * Math.sin(camTheta),
    camY,
    camRadius * Math.cos(camTheta),
  );
  camera!.lookAt(0, Math.max(1.2, BASE_HEIGHT * 0.5 + bass * 1.5), 0);

  // Lava glow — bass-amplitude × heat drives PointLight intensity and floor emissive
  const lavaAmp = bass;
  const targetLavaIntensity = lavaAmp * heat * (isMobile ? 18 : 38);
  lavaLight!.intensity += (targetLavaIntensity - lavaLight!.intensity) * (1 - Math.pow(0.35, dt));
  // Colour shifts: low heat = deep red, high heat = bright orange
  lavaLight!.color.setRGB(1.0, 0.18 + heat * 0.42, 0.0);

  const targetFloorEmit = lavaAmp * heat * 0.65;
  floorMat!.emissiveIntensity +=
    (targetFloorEmit - floorMat!.emissiveIntensity) * (1 - Math.pow(0.35, dt));
  floorMat!.emissive.setRGB(1.0, 0.12 + heat * 0.38, 0.0);

  // Render
  if (composer) {
    composer.render();
  } else {
    renderer!.render(scene!, camera!);
  }
}

// ── Reset (window resize) ─────────────────────────────────────────────────────

export function resetBasalt(): void {
  if (!initialized) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer?.setSize(w, h);
  if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
  composer?.setSize(w, h);
}

// ── Dispose (viz switch / page unload) ───────────────────────────────────────

export function disposeBasalt(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;
  columnMesh?.geometry.dispose();
  columnMat?.dispose();
  floorMesh?.geometry.dispose();
  floorMat?.dispose();
  composer?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();
  threeCanvas  = null;  renderer   = null;  scene      = null;  camera   = null;
  composer     = null;  columnMesh = null;  columnMat  = null;
  floorMesh    = null;  floorMat   = null;  lavaLight  = null;
  beatImpulse  = 0;     lastBeatIndex = -1; camTheta   = 0;     time     = 0;
  colHeight.fill(BASE_HEIGHT);
  colTarget.fill(BASE_HEIGHT);
  initialized  = false;
}
