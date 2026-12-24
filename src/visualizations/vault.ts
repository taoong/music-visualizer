/**
 * Vault: first-person flight down an endless nave of extruded vault ribs.
 * Each rib is an ExtrudeGeometry arch (superellipse profile) in an InstancedMesh.
 * Ribs are "minted" at the far end of the nave from the live spectrum — bass
 * lifts the rib's height, mids widen it, highs warm its stone — then ride toward
 * the camera, so the architecture is a physical record of the last few seconds
 * of music. Heights/widths ease continuously toward targets; beats only add a
 * decaying kick to flight speed, FOV and the travelling light.
 * Look: matte travertine under a single warm point light riding ahead of the
 * camera, polished dark floor, fog; no glow, no rainbow.
 * Inspired by Louis Kahn's Kimbell Art Museum cycloid vaults (Fort Worth, 1972;
 * https://www.kimbellart.org/about/architecture) and Peter Zumthor's stone interiors.
 *
 * Sliders: Profile (structural: flat cycloid → round → pointed gothic arch),
 * Pace (flight speed), Warmth (light colour temperature).
 */

import * as THREE from 'three';
import { store } from '../state/store';
import { getBandAverages } from './helpers';
import { audioEngine } from '../audio/engine';
import { isMobile } from '../utils/constants';

const RIBS = isMobile ? 12 : 24;
const SPACING = 5;
const TOTAL = RIBS * SPACING;
const HALF_W = 4.2;
const BASE_H = 3.2;
const DEPTH = 0.9;
const THICK = 0.55;
const CURVE_PTS = isMobile ? 16 : 28;

let initialized = false;
let threeCanvas: HTMLCanvasElement | null = null;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let geo: THREE.ExtrudeGeometry | null = null;
let mat: THREE.MeshStandardMaterial | null = null;
let mesh: THREE.InstancedMesh | null = null;
let floorGeo: THREE.PlaneGeometry | null = null;
let floorMat: THREE.MeshStandardMaterial | null = null;
let floor: THREE.Mesh | null = null;
let keyLight: THREE.PointLight | null = null;
let fillLight: THREE.HemisphereLight | null = null;
let vizModeUnsub: (() => void) | null = null;

let builtProfile = -1;
let time = 0;
let travel = 0;
let lastBeatIndex = -1;
let beatKick = 0;
const ampSm = new Float32Array(7);
const curH = new Float32Array(RIBS).fill(0.6);
const curW = new Float32Array(RIBS).fill(1);
const tgtH = new Float32Array(RIBS).fill(1);
const tgtW = new Float32Array(RIBS).fill(1);
const tgtWarm = new Float32Array(RIBS).fill(0.3);
const curWarm = new Float32Array(RIBS).fill(0.3);
const prevD = new Float32Array(RIBS);
const dummy = new THREE.Object3D();
const stoneA = new THREE.Color(0xb9b2a3);
const stoneB = new THREE.Color(0xd9a56a);
const tmpCol = new THREE.Color();
const colCool = new THREE.Color(0xaec4ff);
const colWarm = new THREE.Color(0xffb060);

/** Superellipse half-arch height at u in [-1,1]; exponent n falls as profile rises. */
function archY(u: number, n: number): number {
  const a = Math.min(1, Math.abs(u));
  return Math.pow(Math.max(0, 1 - Math.pow(a, n)), 1 / n);
}

function buildGeometry(profile: number): THREE.ExtrudeGeometry {
  const n = 3.0 - 2.0 * profile; // 3.0 flat cycloid-like → 1.0 pointed
  const shape = new THREE.Shape();
  for (let i = 0; i <= CURVE_PTS; i++) {
    const u = -1 + (2 * i) / CURVE_PTS;
    const x = u * HALF_W, y = archY(u, n) * BASE_H;
    if (i === 0) shape.moveTo(x, 0); else shape.lineTo(x, y);
  }
  for (let i = CURVE_PTS; i >= 0; i--) {
    const u = -1 + (2 * i) / CURVE_PTS;
    const x = u * (HALF_W - THICK), y = archY(u, n) * (BASE_H - THICK);
    shape.lineTo(x, i === 0 || i === CURVE_PTS ? 0 : y);
  }
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: DEPTH, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, -DEPTH / 2);
  return g;
}

function setup(): void {
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: !isMobile, alpha: false });
  renderer.setPixelRatio(isMobile ? 1.0 : Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050505);
  scene.fog = new THREE.FogExp2(0x050505, 0.028);
  camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.1, 200);

  const prof = store.config.vaultProfile ?? 0.3;
  geo = buildGeometry(prof);
  builtProfile = prof;
  mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.0 });
  mesh = new THREE.InstancedMesh(geo, mat, RIBS);
  mesh.frustumCulled = false;
  for (let i = 0; i < RIBS; i++) mesh.setColorAt(i, stoneA);
  scene.add(mesh);

  floorGeo = new THREE.PlaneGeometry(HALF_W * 2 + 8, TOTAL + 40);
  floorMat = new THREE.MeshStandardMaterial({ color: 0x1a1816, roughness: 0.32, metalness: 0.35 });
  floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, -TOTAL / 2);
  scene.add(floor);

  keyLight = new THREE.PointLight(0xffc27a, 160, 60, 1.5);
  scene.add(keyLight);
  fillLight = new THREE.HemisphereLight(0x5a6b85, 0x0c0907, 0.35);
  scene.add(fillLight);

  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'vault' ? 'block' : 'none';
  });
  initialized = true;
}

export function drawVault(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !camera || !mesh || !keyLight || !mat) return;

  const w = window.innerWidth, h = window.innerHeight;
  if (threeCanvas && threeCanvas.width !== Math.floor(w * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  const cfg = store.config;
  const profile = cfg.vaultProfile ?? 0.3;
  const pace = cfg.vaultPace ?? 0.5;
  const warmth = cfg.vaultWarmth ?? 0.6;

  if (Math.abs(profile - builtProfile) > 0.03) {
    const old = geo;
    geo = buildGeometry(profile);
    builtProfile = profile;
    mesh.geometry = geo;
    old?.dispose();
  }

  time += dt * 0.016;
  const { amps } = getBandAverages(7);
  for (let i = 0; i < 7; i++) ampSm[i] += ((amps[i] ?? 0) - ampSm[i]) * Math.min(1, 0.15 * dt);

  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const adj = audioEngine.getPlaybackPosition() - state.beatOffset;
    const idx = adj >= 0 ? Math.floor(adj / state.beatIntervalSec) : -1;
    if (idx > lastBeatIndex) { lastBeatIndex = idx; beatKick = 1; }
  }
  beatKick *= Math.pow(0.92, dt);

  const low = (ampSm[0] + ampSm[1] + ampSm[2]) / 3;
  const mid = (ampSm[3] + ampSm[4]) / 2;
  const high = (ampSm[5] + ampSm[6]) / 2;
  const speed = 2.5 + pace * 14 + low * 5 + beatKick * 4;
  travel += speed * dt * 0.0167;

  for (let i = 0; i < RIBS; i++) {
    const d = (i * SPACING + travel) % TOTAL;
    if (d < prevD[i]) { // wrapped to the far end: mint a new rib from the live spectrum
      tgtH[i] = 0.75 + low * 1.1;
      tgtW[i] = 0.85 + mid * 0.45;
      tgtWarm[i] = Math.min(1, high * 1.6);
      curH[i] = 0.3; curW[i] = 0.7;
    }
    prevD[i] = d;
    const e = Math.min(1, 0.06 * dt);
    curH[i] += (tgtH[i] - curH[i]) * e;
    curW[i] += (tgtW[i] - curW[i]) * e;
    curWarm[i] += (tgtWarm[i] - curWarm[i]) * e;
    dummy.position.set(0, 0, 4 - d);
    dummy.scale.set(curW[i], curH[i], 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    tmpCol.copy(stoneA).lerp(stoneB, curWarm[i]);
    mesh.setColorAt(i, tmpCol);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  const cx = Math.sin(time * 0.45) * 0.9, cy = 1.7 + Math.sin(time * 0.7) * 0.25 + low * 0.3;
  camera.position.set(cx, cy, 0);
  camera.up.set(Math.sin(time * 0.3) * 0.04, 1, 0);
  camera.lookAt(cx * 0.4 + Math.sin(time * 0.2) * 0.6, 2.0 + Math.sin(time * 0.33) * 0.3, -20);
  camera.fov = 66 + beatKick * 5 + pace * 4;
  camera.updateProjectionMatrix();

  keyLight.position.set(cx, BASE_H * 0.8, -9 - low * 5);
  keyLight.intensity = 130 + low * 160 + beatKick * 120;
  keyLight.color.copy(colCool).lerp(colWarm, warmth);
  if (fillLight) fillLight.intensity = 0.3 + warmth * 0.1;

  renderer.render(scene, camera);
}

export function resetVault(): void {
  lastBeatIndex = -1;
  beatKick = 0;
  ampSm.fill(0);
  for (let i = 0; i < RIBS; i++) { tgtH[i] = 1; tgtW[i] = 1; tgtWarm[i] = 0.3; }
}

export function disposeVault(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;
  mesh?.dispose();
  geo?.dispose();
  mat?.dispose();
  floorGeo?.dispose();
  floorMat?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();
  threeCanvas = null; renderer = null; scene = null; camera = null;
  geo = null; mat = null; mesh = null; floor = null; floorGeo = null; floorMat = null;
  keyLight = null; fillLight = null;
  time = 0; travel = 0; lastBeatIndex = -1; beatKick = 0; builtProfile = -1;
  ampSm.fill(0); curH.fill(0.6); curW.fill(1); curWarm.fill(0.3); prevD.fill(0);
  for (let i = 0; i < RIBS; i++) { tgtH[i] = 1; tgtW[i] = 1; tgtWarm[i] = 0.3; }
  initialized = false;
}
