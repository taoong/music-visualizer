/**
 * Umbra: shadow theater; 7 geometric forms hover above a warm-lit ground plane;
 * forms are opacity-0 (colorWrite=false) but cast rich shadows via a single
 * SpotLight shadow map — the shadow IS the artwork; audio drives form height,
 * scale, and slow rotation; camera orbits at low-angle over the floor;
 * inspired by Kumi Yamashita "City" (1999) shadow sculpture
 * https://www.kumiyamashita.com/work/city/ and Lee Ufan "Relatum" (1968–present)
 * stone / space / shadow triptychs — art that uses negative space and indirect
 * presence rather than direct display.
 */

import * as THREE from 'three';
import { store } from '../state/store';
import { getBandAverages } from './helpers';
import { audioEngine } from '../audio/engine';
import { isMobile } from '../utils/constants';

// ── Module state ──────────────────────────────────────────────────────────────

let initialized    = false;
let threeCanvas    : HTMLCanvasElement | null = null;
let renderer       : THREE.WebGLRenderer | null = null;
let scene          : THREE.Scene | null = null;
let camera         : THREE.PerspectiveCamera | null = null;
let spotLight      : THREE.SpotLight | null = null;
let formMeshes     : THREE.Mesh[] = [];
let invisMat       : THREE.MeshBasicMaterial | null = null;
let groundMesh     : THREE.Mesh | null = null;
let groundMat      : THREE.MeshStandardMaterial | null = null;
let vizModeUnsub   : (() => void) | null = null;

let time           = 0;
let cameraAngle    = 0;
let cameraVelKick  = 0;
let lastBeatIndex  = -1;
let beatKick       = 0;

// per-form animation state (7 bands)
const formY       = new Float32Array(7).fill(4.0);
const formYVel    = new Float32Array(7).fill(0.0);
const formSc      = new Float32Array(7).fill(1.0);
const formRotY    = new Float32Array(7).fill(0.0);
const formRotX    = new Float32Array(7).fill(0.0);
const formDriftX  = new Float32Array(7).fill(0.0);
const formDriftZ  = new Float32Array(7).fill(0.0);

// ── Constants ─────────────────────────────────────────────────────────────────

const CAMERA_RADIUS     = isMobile ? 46 : 38;
const CAMERA_HEIGHT     = isMobile ? 26 : 22;
const CAMERA_ORBIT_SPD  = 0.00014;  // very slow orbit

// 7 asymmetric positions from left (sub-bass) to right (brilliance) with
// z-offsets so they never form a ring or symmetric pattern
const BASE_POS: [number, number, number][] = [
  [-18.0, 0, -4.5],
  [-11.5, 0,  5.0],
  [ -5.5, 0, -2.0],
  [  0.5, 0,  7.5],
  [  6.5, 0, -4.0],
  [ 12.5, 0,  3.5],
  [ 18.5, 0, -1.5],
];

// ── Setup ─────────────────────────────────────────────────────────────────────

function setup(): void {
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  const w = window.innerWidth;
  const h = window.innerHeight;

  renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: !isMobile, alpha: false });
  renderer.setSize(w, h);
  renderer.setPixelRatio(isMobile ? 1.0 : Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type    = THREE.PCFSoftShadowMap;
  renderer.toneMapping       = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  renderer.outputColorSpace  = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020202);

  camera = new THREE.PerspectiveCamera(44, w / h, 0.5, 300);
  camera.position.set(CAMERA_RADIUS, CAMERA_HEIGHT, 0);
  camera.lookAt(0, 0, 0);

  // ── Lights ──

  // Very faint warm ambient — prevents absolute black in shadow troughs
  scene.add(new THREE.AmbientLight(0x0c0906, 0.6));

  // Primary SpotLight — sole illumination, casts all shadows
  spotLight = new THREE.SpotLight(0xfff2d8, 14.0);
  spotLight.position.set(-16, 52, -10);
  spotLight.target.position.set(1, 0, 2);
  spotLight.castShadow     = true;
  spotLight.angle          = Math.PI / 6.5;  // ~28° cone
  spotLight.penumbra       = 0.25;
  spotLight.decay          = 0.4;
  spotLight.shadow.mapSize.width  = isMobile ? 1024 : 2048;
  spotLight.shadow.mapSize.height = isMobile ? 1024 : 2048;
  spotLight.shadow.camera.near    = 20;
  spotLight.shadow.camera.far     = 120;
  spotLight.shadow.bias           = -0.0003;
  scene.add(spotLight);
  scene.add(spotLight.target);

  // ── Ground ──

  const groundGeo = new THREE.PlaneGeometry(110, 110, 1, 1);
  groundMat = new THREE.MeshStandardMaterial({
    color    : 0xc48840,  // warm ochre / amber
    roughness: 0.93,
    metalness: 0.01,
  });
  groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.rotation.x  = -Math.PI / 2;
  groundMesh.position.y  = 0;
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);

  // ── Invisible shadow-casting forms ──
  // Material with colorWrite=false (renders nothing to framebuffer) but the
  // mesh still appears in the SpotLight shadow depth map (castShadow=true).
  // The shadow map pass uses its own depth material, ignoring colorWrite.
  invisMat = new THREE.MeshBasicMaterial({
    transparent: true,
    opacity    : 0,
    depthWrite : false,
  });
  invisMat.colorWrite = false;

  const seg = isMobile ? 8 : 16;
  const geos: THREE.BufferGeometry[] = [
    new THREE.BoxGeometry(4.5, 4.5, 4.5),
    new THREE.SphereGeometry(3.0, seg, seg),
    new THREE.ConeGeometry(2.6, 5.5, seg),
    new THREE.TorusGeometry(2.2, 0.75, seg / 2, seg * 2),
    new THREE.CylinderGeometry(0.4, 3.2, 5.5, seg),
    new THREE.OctahedronGeometry(3.4, isMobile ? 0 : 1),
    new THREE.TorusKnotGeometry(1.6, 0.52, isMobile ? 48 : 96, isMobile ? 8 : 10, 2, 3),
  ];

  formMeshes = geos.map((geo, i) => {
    const mesh = new THREE.Mesh(geo, invisMat!);
    mesh.position.set(...BASE_POS[i]);
    mesh.position.y = 4;
    mesh.castShadow = true;
    scene!.add(mesh);
    return mesh;
  });

  // Hide/show on viz switch
  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'umbra' ? 'block' : 'none';
  });

  initialized = true;
}

// ── Draw (called by p5 draw loop ~60 fps) ─────────────────────────────────────

export function drawUmbra(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !camera || !spotLight) return;

  // Handle resize
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (renderer.domElement.width !== w || renderer.domElement.height !== h) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  time += dt * 0.016;

  const { amps, transients } = getBandAverages(7);
  const cfg = store.config;

  // Config sliders
  const heightT   = cfg.umbraHeight  ?? 0.4;  // 0=near ground, 1=high above
  const scatterT  = cfg.umbraScatter ?? 0.6;  // audio sensitivity
  const shadowT   = cfg.umbraShadow  ?? 0.25; // penumbra (shadow softness)

  // Apply penumbra from slider: 0 → crisp (0.03), 1 → very soft (0.88)
  spotLight.penumbra = 0.03 + shadowT * 0.85;

  // ── Beat detection ──
  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos      = audioEngine.getPlaybackPosition();
    const adjusted = pos - state.beatOffset;
    const beatIdx  = adjusted >= 0 ? Math.floor(adjusted / state.beatIntervalSec) : -1;
    if (beatIdx > lastBeatIndex) {
      lastBeatIndex  = beatIdx;
      beatKick       = 1.0;
      cameraVelKick += 0.0035;
    }
  }

  // Decay beat kick
  beatKick      *= Math.pow(0.88, dt);
  cameraVelKick *= Math.pow(0.93, dt);

  // Slight spotlight brightness surge on beat
  const targetIntensity = 14.0 + beatKick * 5.5;
  spotLight.intensity = THREE.MathUtils.lerp(spotLight.intensity, targetIntensity, 0.1 * dt);

  // ── Camera orbit ──
  cameraAngle += (CAMERA_ORBIT_SPD + cameraVelKick) * dt;
  camera.position.x = Math.cos(cameraAngle) * CAMERA_RADIUS;
  camera.position.z = Math.sin(cameraAngle) * CAMERA_RADIUS;
  camera.position.y = CAMERA_HEIGHT;
  camera.lookAt(0, 0, 0);

  // ── Update forms — CHOP-style continuous signal flow ──
  const baseHoverY = 1.2 + heightT * 15.0;  // 1.2 (near floor) → 16.2 (high above)

  for (let i = 0; i < 7; i++) {
    const amp = amps[i] ?? 0;
    const tMult = (transients[i] ?? 1.0) - 1.0; // excess above baseline

    // Target Y: base height + audio amplitude + beat
    const targetY = baseHoverY + amp * 9.0 * scatterT + beatKick * 1.8 + tMult * 1.5 * scatterT;
    // Spring toward target
    formYVel[i] += (targetY - formY[i]) * 0.09 * dt;
    formYVel[i] *= Math.pow(0.82, dt);
    formY[i]    += formYVel[i] * dt;

    // Target scale: base 1 + audio-driven inflation
    const targetSc = 1.0 + amp * 0.6 * scatterT + tMult * 0.2 * scatterT;
    formSc[i]  = THREE.MathUtils.lerp(formSc[i], Math.max(0.25, targetSc), 0.08 * dt);

    // Slow continuous rotation — driven subtly by audio
    formRotY[i] += (0.00025 + amp * 0.0010 * scatterT) * dt;
    formRotX[i] += (0.00008 + amp * 0.00040 * scatterT) * dt;

    // Very subtle lateral drift from amplitude asymmetry
    const driftTX = (amp - 0.4) * 1.6 * scatterT;
    const driftTZ = (amp - 0.4) * 0.8 * scatterT;
    formDriftX[i] = THREE.MathUtils.lerp(formDriftX[i], driftTX, 0.025 * dt);
    formDriftZ[i] = THREE.MathUtils.lerp(formDriftZ[i], driftTZ, 0.025 * dt);

    const mesh = formMeshes[i];
    if (!mesh) continue;
    mesh.position.set(
      BASE_POS[i][0] + formDriftX[i],
      formY[i],
      BASE_POS[i][2] + formDriftZ[i],
    );
    mesh.scale.setScalar(formSc[i]);
    mesh.rotation.y = formRotY[i];
    mesh.rotation.x = formRotX[i];
  }

  renderer.render(scene, camera);
}

// ── Reset ─────────────────────────────────────────────────────────────────────

export function resetUmbra(): void {
  if (!initialized) return;
  renderer?.setSize(window.innerWidth, window.innerHeight);
  if (camera) {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
}

// ── Dispose ───────────────────────────────────────────────────────────────────

export function disposeUmbra(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;
  for (const mesh of formMeshes) mesh.geometry.dispose();
  invisMat?.dispose();
  groundMesh?.geometry.dispose();
  groundMat?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();
  threeCanvas   = null;  renderer   = null;  scene      = null;
  camera        = null;  spotLight  = null;  groundMesh = null;
  groundMat     = null;  invisMat   = null;  formMeshes = [];
  time          = 0;     cameraAngle = 0;    cameraVelKick = 0;
  lastBeatIndex = -1;    beatKick   = 0;
  formY.fill(4.0);  formYVel.fill(0.0);  formSc.fill(1.0);
  formRotY.fill(0.0);  formRotX.fill(0.0);
  formDriftX.fill(0.0);  formDriftZ.fill(0.0);
  initialized   = false;
}
