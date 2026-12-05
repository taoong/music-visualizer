/**
 * Tensegrity — Kenneth Snelson floating-compression sculpture
 *
 * 7 stacked triangular tensegrity prism stages, one per audio frequency band
 * (sub-bass at the foundation, brilliance at the tip). Rigid compression rods
 * "float" in space, suspended entirely by continuous-tension cables — the
 * impossibly elegant structure is the visual content.
 *
 * Band amplitude drives stage height via CHOP-style continuous lerp; beats
 * add a brief vertical impulse that travels upward through the tower with
 * exponential decay, so the structure breathes rather than snapping.
 *
 * Camera orbits at mid-height on a slow elliptical path. A single warm
 * directional key light rakes across the structure from above-left; a cool
 * steel fill counters from below-right: drama from geometry and shadow, not
 * bloom.
 *
 * Inspired by Kenneth Snelson "Needle Tower" (1968, Hirshhorn Museum &
 * Sculpture Garden, Washington DC, https://hirshhorn.si.edu/collection/) and
 * his broader "floating compression" sculptural practice, in which rigid rods
 * appear to hover in space, suspended entirely by continuous-tension cables.
 *
 * Sliders
 *   Stages  — 3–7 stacked tensegrity prisms (structural: rebuilds geometry)
 *   Tension — audio amplitude sensitivity (how far stages expand under load)
 *   Drift   — camera orbit + key-light rotation speed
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

// Rods: InstancedMesh of a unit cylinder scaled/oriented per instance
let rodMesh: THREE.InstancedMesh | null = null;
let rodGeo: THREE.CylinderGeometry | null = null;
let rodMat: THREE.MeshStandardMaterial | null = null;

// Cables: single LineSegments updated each frame
let cableMesh: THREE.LineSegments | null = null;
let cableGeo: THREE.BufferGeometry | null = null;
let cableMat: THREE.LineBasicMaterial | null = null;
let cablePositions: Float32Array | null = null;

// Lighting
let keyLight: THREE.DirectionalLight | null = null;
let fillLight: THREE.DirectionalLight | null = null;

let vizModeUnsub: (() => void) | null = null;

// ── Per-stage dynamics ────────────────────────────────────────────────────────

const MAX_STAGES = 7;
let currentStageCount = 0;

// per-stage current height (y-distance from bottom to top triangle)
const stageH = new Float32Array(MAX_STAGES);     // current height
const stageHTarget = new Float32Array(MAX_STAGES); // CHOP target
const stageKick = new Float32Array(MAX_STAGES);  // beat impulse decay

const BASE_H = 2.2;        // rest height per stage (world units)
const STAGE_R = 1.4;       // triangle circumradius (world units)
const ROD_RADIUS = 0.055;  // radius of compression rod cylinder

let time = 0;
let cameraTheta = 0;
let cameraPhi = 0.42; // slight downward tilt
let lastBeatIndex = -1;
let beatKick = 0;

// ── Tensegrity prism geometry helpers ────────────────────────────────────────

/**
 * Returns the 6 vertices of a tensegrity prism stage.
 * Bottom triangle at y = yBase, top triangle at y = yBase + height.
 * Top is rotated 60° relative to bottom.
 */
function stageVertices(
  stageIdx: number,
  yBase: number,
  height: number,
): [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] {
  const R = STAGE_R;
  const rot = (stageIdx % 2) * (Math.PI / 3); // alternating CW/CCW for visual variety
  const b: [THREE.Vector3, THREE.Vector3, THREE.Vector3] = [
    new THREE.Vector3(R * Math.cos(rot + 0),             yBase,          R * Math.sin(rot + 0)),
    new THREE.Vector3(R * Math.cos(rot + 2 * Math.PI / 3), yBase,        R * Math.sin(rot + 2 * Math.PI / 3)),
    new THREE.Vector3(R * Math.cos(rot + 4 * Math.PI / 3), yBase,        R * Math.sin(rot + 4 * Math.PI / 3)),
  ];
  const topRot = rot + Math.PI / 3; // top triangle rotated 60°
  const t: [THREE.Vector3, THREE.Vector3, THREE.Vector3] = [
    new THREE.Vector3(R * Math.cos(topRot + 0),             yBase + height, R * Math.sin(topRot + 0)),
    new THREE.Vector3(R * Math.cos(topRot + 2 * Math.PI / 3), yBase + height, R * Math.sin(topRot + 2 * Math.PI / 3)),
    new THREE.Vector3(R * Math.cos(topRot + 4 * Math.PI / 3), yBase + height, R * Math.sin(topRot + 4 * Math.PI / 3)),
  ];
  return [b[0], b[1], b[2], t[0], t[1], t[2]];
}

/**
 * Returns rod endpoint pairs for a tensegrity prism stage.
 * Each rod connects one bottom vertex to one (non-adjacent) top vertex.
 */
function stageRods(verts: ReturnType<typeof stageVertices>): Array<[THREE.Vector3, THREE.Vector3]> {
  // Classic 3-rod tensegrity: b[0]→t[1], b[1]→t[2], b[2]→t[0]
  return [
    [verts[0], verts[4]], // b[0] → t[1]
    [verts[1], verts[5]], // b[1] → t[2]
    [verts[2], verts[3]], // b[2] → t[0]
  ];
}

/**
 * Returns cable endpoint pairs for a tensegrity prism stage.
 * 3 cables at bottom, 3 at top, 3 diagonals (bottom→top same position).
 */
function stageCables(verts: ReturnType<typeof stageVertices>): Array<[THREE.Vector3, THREE.Vector3]> {
  return [
    // Bottom triangle cables
    [verts[0], verts[1]],
    [verts[1], verts[2]],
    [verts[2], verts[0]],
    // Top triangle cables
    [verts[3], verts[4]],
    [verts[4], verts[5]],
    [verts[5], verts[3]],
    // Vertical diagonal cables (b[i] → t[i])
    [verts[0], verts[3]],
    [verts[1], verts[4]],
    [verts[2], verts[5]],
  ];
}

// ── Rod matrix helper ─────────────────────────────────────────────────────────

const _dummy = new THREE.Object3D();

function setCylinderMatrix(
  mesh: THREE.InstancedMesh,
  idx: number,
  a: THREE.Vector3,
  b: THREE.Vector3,
): void {
  const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  if (len < 0.001) return;

  _dummy.position.copy(mid);
  // CylinderGeometry is oriented along Y axis by default
  const up = new THREE.Vector3(0, 1, 0);
  const quat = new THREE.Quaternion().setFromUnitVectors(up, dir.normalize());
  _dummy.quaternion.copy(quat);
  _dummy.scale.set(1, len, 1);
  _dummy.updateMatrix();
  mesh.setMatrixAt(idx, _dummy.matrix);
}

// ── Setup ─────────────────────────────────────────────────────────────────────

function countRods(stages: number): number { return stages * 3; }
function countCables(stages: number): number {
  // 9 per stage + 3 inter-stage cables for each gap
  return stages * 9 + Math.max(0, stages - 1) * 3;
}

function setup(): void {
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: !isMobile, alpha: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !isMobile;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060608);

  const w = window.innerWidth;
  const h = window.innerHeight;
  camera = new THREE.PerspectiveCamera(52, w / h, 0.1, 400);
  camera.position.set(0, 7, 22);
  camera.lookAt(0, 7, 0);

  // Lighting: warm key + cool fill (no rainbow, no neon)
  const ambient = new THREE.AmbientLight(0x1a1a2e, 0.35);
  scene.add(ambient);

  keyLight = new THREE.DirectionalLight(0xffd5a0, 2.4); // warm amber key
  keyLight.position.set(6, 18, 8);
  keyLight.castShadow = !isMobile;
  if (keyLight.shadow) {
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 80;
    keyLight.shadow.camera.left = -16;
    keyLight.shadow.camera.right = 16;
    keyLight.shadow.camera.top = 24;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.001;
  }
  scene.add(keyLight);

  fillLight = new THREE.DirectionalLight(0x8090c8, 0.7); // cool steel fill
  fillLight.position.set(-8, -4, -10);
  scene.add(fillLight);

  // Ground plane (receives shadows, no glow)
  const groundGeo = new THREE.PlaneGeometry(60, 60);
  const groundMat = new THREE.MeshStandardMaterial({
    color: 0x0d0d12,
    roughness: 0.95,
    metalness: 0.0,
  });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.1;
  ground.receiveShadow = !isMobile;
  scene.add(ground);

  // Build initial geometry
  const stages = getStages();
  buildGeometry(stages);

  // Post-processing: subtle bloom for warm specular highlights
  const res = new THREE.Vector2(w, h);
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  if (!isMobile) {
    const bloom = new UnrealBloomPass(res, 0.18, 0.4, 0.85);
    composer.addPass(bloom);
  }
  composer.addPass(new OutputPass());

  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'tensegrity' ? 'block' : 'none';
  });

  // Initialize stage heights
  for (let i = 0; i < MAX_STAGES; i++) {
    stageH[i] = BASE_H;
    stageHTarget[i] = BASE_H;
    stageKick[i] = 0;
  }

  initialized = true;
}

function getStages(): number {
  // tensegrityStages slider: 0–1 → 3–7 stages
  const t = store.config.tensegrityStages ?? 1.0;
  return Math.round(3 + t * 4); // 3 to 7
}

function buildGeometry(stages: number): void {
  if (!scene) return;

  // Dispose old geometry
  if (rodMesh) { scene.remove(rodMesh); rodMesh.dispose(); rodMesh = null; }
  if (rodGeo) { rodGeo.dispose(); rodGeo = null; }
  if (rodMat) { rodMat.dispose(); rodMat = null; }
  if (cableMesh) { scene.remove(cableMesh); cableMesh = null; }
  if (cableGeo) { cableGeo.dispose(); cableGeo = null; }
  if (cableMat) { cableMat.dispose(); cableMat = null; }

  currentStageCount = stages;

  const nRods = countRods(stages);
  const nCables = countCables(stages);

  // Rods: dark carbon-fibre look
  rodGeo = new THREE.CylinderGeometry(ROD_RADIUS, ROD_RADIUS, 1, isMobile ? 6 : 10);
  rodMat = new THREE.MeshStandardMaterial({
    color: 0x1a1c20,
    roughness: 0.65,
    metalness: 0.60,
  });
  rodMesh = new THREE.InstancedMesh(rodGeo, rodMat, nRods);
  rodMesh.castShadow = !isMobile;
  rodMesh.receiveShadow = !isMobile;
  scene.add(rodMesh);

  // Cables: bright silver-white lines
  cableMat = new THREE.LineBasicMaterial({
    color: 0xd8dce8,
    linewidth: 1, // only works on WebGL2 with appropriate shader
  });
  cablePositions = new Float32Array(nCables * 2 * 3); // 2 verts × 3 floats per segment
  cableGeo = new THREE.BufferGeometry();
  cableGeo.setAttribute('position', new THREE.BufferAttribute(cablePositions, 3));
  cableMesh = new THREE.LineSegments(cableGeo, cableMat);
  scene.add(cableMesh);
}

// ── Update geometry each frame ────────────────────────────────────────────────

function updateGeometry(): void {
  if (!rodMesh || !cableGeo || !cablePositions || !scene) return;

  const stages = currentStageCount;

  // Accumulate y offsets as we go up through stages
  let yBase = 0;
  let rodIdx = 0;
  let cableIdx = 0;

  // Remember previous stage's top vertices for inter-stage cables
  let prevTopVerts: [THREE.Vector3, THREE.Vector3, THREE.Vector3] | null = null;

  for (let s = 0; s < stages; s++) {
    const h = stageH[s];
    const verts = stageVertices(s, yBase, h);

    // Rods (3 per stage)
    const rods = stageRods(verts);
    for (const [a, b] of rods) {
      setCylinderMatrix(rodMesh, rodIdx++, a, b);
    }

    // Cables (9 per stage)
    const cables = stageCables(verts);
    for (const [a, b] of cables) {
      cablePositions[cableIdx * 6 + 0] = a.x;
      cablePositions[cableIdx * 6 + 1] = a.y;
      cablePositions[cableIdx * 6 + 2] = a.z;
      cablePositions[cableIdx * 6 + 3] = b.x;
      cablePositions[cableIdx * 6 + 4] = b.y;
      cablePositions[cableIdx * 6 + 5] = b.z;
      cableIdx++;
    }

    // Inter-stage cables: connect current bottom → previous top (3 cables)
    if (prevTopVerts) {
      const curBot: [THREE.Vector3, THREE.Vector3, THREE.Vector3] = [verts[0], verts[1], verts[2]];
      for (let j = 0; j < 3; j++) {
        const a = prevTopVerts[j];
        const b = curBot[j];
        cablePositions[cableIdx * 6 + 0] = a.x;
        cablePositions[cableIdx * 6 + 1] = a.y;
        cablePositions[cableIdx * 6 + 2] = a.z;
        cablePositions[cableIdx * 6 + 3] = b.x;
        cablePositions[cableIdx * 6 + 4] = b.y;
        cablePositions[cableIdx * 6 + 5] = b.z;
        cableIdx++;
      }
    }

    prevTopVerts = [verts[3], verts[4], verts[5]];
    yBase += h;
  }

  rodMesh.instanceMatrix.needsUpdate = true;
  cableGeo.attributes['position'].needsUpdate = true;
}

// ── Draw ──────────────────────────────────────────────────────────────────────

export function drawTensegrity(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !camera || !composer) return;

  time += dt * 0.016;

  const { amps } = getBandAverages(7);
  const cfg = store.config;

  // Structural: rebuild geometry if stage count changed
  const desiredStages = getStages();
  if (desiredStages !== currentStageCount) {
    buildGeometry(desiredStages);
  }

  // CHOP-style: lerp each stage height toward audio-driven target
  const tension = cfg.tensegrityTension ?? 0.5; // 0–1
  const maxExpand = tension * 2.8; // max expansion beyond BASE_H
  const lerpFactor = 1.0 - Math.pow(0.04, dt * 0.06);

  for (let i = 0; i < currentStageCount; i++) {
    const bandIdx = Math.floor((i / currentStageCount) * 7);
    const amp = amps[Math.min(bandIdx, 6)] ?? 0;
    stageHTarget[i] = BASE_H + amp * maxExpand + stageKick[i];
    stageKick[i] *= Math.pow(0.985, dt);
    stageH[i] += (stageHTarget[i] - stageH[i]) * lerpFactor;
  }

  // Beat detection: kick propagates upward with delay+decay
  const st = store.state;
  if (st.beatIntervalSec > 0 && st.isPlaying) {
    const pos = audioEngine.getPlaybackPosition();
    const adj = pos - st.beatOffset;
    const beatIdx = adj >= 0 ? Math.floor(adj / st.beatIntervalSec) : -1;
    if (beatIdx > lastBeatIndex) {
      lastBeatIndex = beatIdx;
      beatKick = 1.0;
      // Propagate impulse upward through stages
      for (let i = 0; i < currentStageCount; i++) {
        stageKick[i] = beatKick * Math.pow(0.65, i) * 0.9;
      }
    }
  }
  beatKick *= Math.pow(0.90, dt);

  // Update geometry every frame
  updateGeometry();

  // Camera orbit
  const drift = (cfg.tensegrityDrift ?? 0.5) * 0.0007;
  cameraTheta += dt * drift;

  // Compute tower center for camera look-at
  let totalH = 0;
  for (let i = 0; i < currentStageCount; i++) totalH += stageH[i];
  const towerMid = totalH * 0.5;

  const camR = 18 + Math.sin(time * 0.3) * 2.5;
  const camY = towerMid + 3 + Math.sin(cameraPhi + time * 0.11) * 1.5;
  camera.position.set(
    Math.sin(cameraTheta) * camR,
    camY,
    Math.cos(cameraTheta) * camR,
  );
  camera.lookAt(0, towerMid - 1, 0);

  // Key light orbits opposite to camera at slow pace
  if (keyLight) {
    const klTheta = cameraTheta + Math.PI * 0.6;
    keyLight.position.set(
      Math.sin(klTheta) * 14,
      towerMid + 10,
      Math.cos(klTheta) * 10,
    );
    keyLight.target.position.set(0, towerMid, 0);
    keyLight.target.updateMatrixWorld();
  }

  composer.render();
}

// ── Reset ─────────────────────────────────────────────────────────────────────

export function resetTensegrity(): void {
  if (!initialized) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer?.setSize(w, h);
  if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
  composer?.setSize(w, h);
}

// ── Dispose ───────────────────────────────────────────────────────────────────

export function disposeTensegrity(): void {
  if (!initialized) return;

  vizModeUnsub?.();
  vizModeUnsub = null;

  // Rods
  rodMesh?.geometry.dispose();
  (rodMesh?.material as THREE.Material | undefined)?.dispose();
  if (rodMesh && scene) scene.remove(rodMesh);
  rodMesh = null;
  rodGeo?.dispose(); rodGeo = null;
  rodMat?.dispose(); rodMat = null;

  // Cables
  cableGeo?.dispose(); cableGeo = null;
  cableMat?.dispose(); cableMat = null;
  if (cableMesh && scene) scene.remove(cableMesh);
  cableMesh = null;
  cablePositions = null;

  composer?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();

  threeCanvas = null; renderer = null; scene = null; camera = null;
  composer = null; keyLight = null; fillLight = null;
  currentStageCount = 0;
  time = 0; cameraTheta = 0; lastBeatIndex = -1; beatKick = 0;
  for (let i = 0; i < MAX_STAGES; i++) { stageH[i] = BASE_H; stageHTarget[i] = BASE_H; stageKick[i] = 0; }
  initialized = false;
}
