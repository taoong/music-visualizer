/**
 * Endless: Brâncuși's "Endless Column" as a climbing first-person shot.
 * A colonnade of stacked faceted rhomboid modules (InstancedMesh of a flat-shaded
 * LatheGeometry) rises out of sight into dark fog. The camera climbs the shaft in
 * a worm's-eye view, always looking up the column. New modules are minted at the
 * far top end from the live spectrum (bass → girth, mids → twist offset, highs →
 * lean) and ride down past the lens, so the music is literally built into the
 * sculpture and read off as you climb. Matte brass under one warm key light that
 * rides with the camera plus a cool hemisphere fill; no glow, no rainbow.
 * Continuous easing everywhere; a beat only adds a decaying climb/FOV kick.
 *
 * Inspired by Constantin Brâncuși "Endless Column" (Târgu Jiu, 1938,
 * https://en.wikipedia.org/wiki/Endless_Column).
 *
 * Sliders: Facets (3–8 sides per module, structural), Colonnade (1–5 columns,
 * structural), Twist (module-to-module rotation), Climb (ascent speed).
 */

import * as THREE from 'three';
import { store } from '../state/store';
import { getBandAverages } from './helpers';
import { audioEngine } from '../audio/engine';
import { isMobile } from '../utils/constants';

const RING = isMobile ? 22 : 40; // modules per column
const MAX_COLS = 5;
const H = 1.0;
const COL_X = [0, -7, 7, -14, 14];

let initialized = false;
let threeCanvas: HTMLCanvasElement | null = null;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let geo: THREE.LatheGeometry | null = null;
let mat: THREE.MeshStandardMaterial | null = null;
let mesh: THREE.InstancedMesh | null = null;
let key: THREE.PointLight | null = null;
let hemi: THREE.HemisphereLight | null = null;
let vizModeUnsub: (() => void) | null = null;

let time = 0;
let climb = 0; // in module units
let maxMinted = -1;
let lastBeatIndex = -1;
let beatKick = 0;
let curSides = 0;
const ampSm = new Float32Array(7);
const girthRing = new Float32Array(RING).fill(1);
const twistRing = new Float32Array(RING);
const leanRing = new Float32Array(RING);
let twistSm = 0.3;
let climbSm = 0.5;
let colsSm = 1;

const dummy = new THREE.Object3D();

function buildGeo(sides: number): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(0.0001, 0), new THREE.Vector2(0.46, 0), new THREE.Vector2(1.0, 0.5),
    new THREE.Vector2(0.46, 1), new THREE.Vector2(0.0001, 1),
  ];
  return new THREE.LatheGeometry(pts, sides);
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
  const bg = new THREE.Color(0x0a0908);
  scene.background = bg;
  scene.fog = new THREE.Fog(bg, 6, isMobile ? 24 : 34);

  camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 80);

  curSides = Math.round(3 + (store.config.endlessFacets ?? 0.5) * 5);
  geo = buildGeo(curSides);
  mat = new THREE.MeshStandardMaterial({ color: 0xb8924f, metalness: 0.45, roughness: 0.42, flatShading: true });
  mesh = new THREE.InstancedMesh(geo, mat, RING * MAX_COLS);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  scene.add(mesh);

  key = new THREE.PointLight(0xffd9a8, 90, 40, 1.6);
  scene.add(key);
  hemi = new THREE.HemisphereLight(0x6f86b8, 0x1a120a, 0.55);
  scene.add(hemi);

  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'endless' ? 'block' : 'none';
  });
  initialized = true;
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function drawEndless(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !camera || !mesh || !geo || !mat || !key) return;

  const w = window.innerWidth, h = window.innerHeight;
  if (threeCanvas && threeCanvas.width !== Math.floor(w * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  const cfg = store.config;
  const ease = Math.min(1, 0.06 * dt);
  twistSm += ((cfg.endlessTwist ?? 0.3) - twistSm) * ease;
  climbSm += ((cfg.endlessClimb ?? 0.5) - climbSm) * ease;
  const colsT = 1 + Math.round((cfg.endlessColonnade ?? 0) * (MAX_COLS - 1));
  colsSm += (colsT - colsSm) * ease;

  // structural: facet count (rebuild only on change)
  const sides = Math.round(3 + (cfg.endlessFacets ?? 0.5) * 5);
  if (sides !== curSides) {
    curSides = sides;
    geo.dispose();
    geo = buildGeo(sides);
    mesh.geometry = geo;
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

  const energy = (ampSm[0] + ampSm[1] + ampSm[2] + ampSm[3] + ampSm[4]) / 5;
  climb += dt * 0.0167 * (0.6 + climbSm * 3.2) * (0.6 + energy * 0.9 + beatKick * 0.8);

  // Mint modules at the far end from the live spectrum.
  const base = Math.floor(climb);
  const top = base + RING - 6;
  if (maxMinted < base) maxMinted = base - 1;
  for (let k = maxMinted + 1; k <= top; k++) {
    const r = ((k % RING) + RING) % RING;
    girthRing[r] = 0.75 + (ampSm[0] * 0.9 + ampSm[1] * 0.7 + ampSm[2] * 0.3);
    twistRing[r] = (ampSm[3] + ampSm[4]) * 0.9 - 0.2;
    leanRing[r] = (ampSm[5] + ampSm[6]) * 0.18;
  }
  maxMinted = top;

  const cols = Math.min(MAX_COLS, Math.round(colsSm));
  let n = 0;
  for (let c = 0; c < cols; c++) {
    const cx = COL_X[c];
    const cz = c === 0 ? 0 : -3 - hash(c) * 6;
    for (let j = 0; j < RING; j++) {
      const k = base - 4 + j;
      const r = ((k % RING) + RING) % RING;
      const gFar = (k - base) / RING;
      const girth = girthRing[r] * (c === 0 ? 1 : 0.85 + hash(c + 3) * 0.3);
      dummy.position.set(cx + leanRing[r] * (k - base) * 0.4 * (c % 2 ? 1 : -1), k * H, cz);
      dummy.rotation.set(0, k * twistSm * 0.45 + twistRing[r] * twistSm * 2 + time * 0.12 * (c % 2 ? 1 : -1), 0);
      dummy.scale.set(girth * 1.5, H * (0.95 + beatKick * 0.04 * Math.sin(k)), girth * 1.5);
      dummy.updateMatrix();
      mesh.setMatrixAt(n++, dummy.matrix);
      void gFar;
    }
  }
  mesh.count = n;
  mesh.instanceMatrix.needsUpdate = true;

  // Worm's-eye climbing camera, hugging the shaft and looking up it.
  const camY = climb * H;
  const a = time * 0.1;
  const rad = 3.6 + Math.sin(time * 0.23) * 0.5 - energy * 0.6;
  const groupCx = cols > 1 ? 0 : 0;
  camera.position.set(groupCx + Math.sin(a) * rad, camY, Math.cos(a) * rad);
  camera.up.set(Math.sin(time * 0.17) * 0.12, 1, 0);
  camera.lookAt(Math.sin(a + 0.6) * 0.6, camY + 14, 0);
  camera.fov = 62 + beatKick * 7 + energy * 4;
  camera.updateProjectionMatrix();

  key.position.set(camera.position.x * 0.6, camY + 2.5, camera.position.z * 0.6 + 1.5);
  key.intensity = 80 + energy * 60 + beatKick * 40;

  renderer.render(scene, camera);
}

export function resetEndless(): void {
  lastBeatIndex = -1;
  beatKick = 0;
  maxMinted = -1;
  ampSm.fill(0);
}

export function disposeEndless(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;
  geo?.dispose();
  mat?.dispose();
  mesh?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();
  threeCanvas = null; renderer = null; scene = null; camera = null;
  geo = null; mat = null; mesh = null; key = null; hemi = null;
  time = 0; climb = 0; maxMinted = -1; lastBeatIndex = -1; beatKick = 0; curSides = 0;
  ampSm.fill(0); girthRing.fill(1); twistRing.fill(0); leanRing.fill(0);
  twistSm = 0.3; climbSm = 0.5; colsSm = 1;
  initialized = false;
}
