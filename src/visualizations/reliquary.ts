/**
 * Reliquary: nested flat-shaded bone-white shells (icosahedra) hang in a dark
 * room, translucent so each one is seen through the others, with a single
 * cobalt light burning at the core — the only accent colour. Seven audio bands
 * continuously displace every shell's facets (summed directional standing
 * waves, CPU-displaced, flat-shaded via screen-space derivatives); outer
 * shells carry the low bands, inner shells the high bands. Beats add a
 * decaying kick to orbit velocity and core light — never a state cut.
 * Camera: slow orbit / dolly that threads through the shells / hard-cut
 * framings (wide, inside, top-down, low).
 * Inspired by Rachel Whiteread's cast-void sculptures and Anish Kapoor's
 * hollowed-volume works (https://www.tate.org.uk/art/artists/rachel-whiteread-2658).
 *
 * Sliders: Layers (structural: 2–5 nested shells), Warp (audio displacement),
 * Camera (structural: orbit / dolly-through / hard cuts).
 */

import * as THREE from 'three';
import { store } from '../state/store';
import { getBandAverages } from './helpers';
import { audioEngine } from '../audio/engine';
import { isMobile } from '../utils/constants';

const MAX_SHELLS = 5;

let initialized = false;
let threeCanvas: HTMLCanvasElement | null = null;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let coreGeo: THREE.IcosahedronGeometry | null = null;
let coreMat: THREE.MeshBasicMaterial | null = null;
let coreLight: THREE.PointLight | null = null;
let keyLight: THREE.DirectionalLight | null = null;
let vizModeUnsub: (() => void) | null = null;

interface Shell {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.MeshStandardMaterial;
  base: Float32Array;
  radius: number;
  band: number;
  spin: THREE.Vector3;
}
const shells: Shell[] = [];

let time = 0;
let lastBeatIndex = -1;
let beatIdx = 0;
let beatKick = 0;
let orbitAngle = 0;
let orbitVel = 0;
const ampSm = new Float32Array(7);
const camPos = new THREE.Vector3(0, 2, 12);
const camTarget = new THREE.Vector3();
const wantPos = new THREE.Vector3();
const wantTarget = new THREE.Vector3();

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
  scene.background = new THREE.Color(0x07080a);
  scene.fog = new THREE.FogExp2(0x07080a, 0.035);
  camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 120);

  keyLight = new THREE.DirectionalLight(0xfff1dc, 2.2);
  keyLight.position.set(5, 7, 4);
  scene.add(keyLight);
  scene.add(new THREE.AmbientLight(0x1a1d24, 0.8));
  coreLight = new THREE.PointLight(0x2f5bff, 60, 30, 1.6);
  scene.add(coreLight);

  coreGeo = new THREE.IcosahedronGeometry(0.28, 1);
  coreMat = new THREE.MeshBasicMaterial({ color: 0x4f78ff });
  scene.add(new THREE.Mesh(coreGeo, coreMat));

  const detail = isMobile ? 1 : 2;
  for (let i = 0; i < MAX_SHELLS; i++) {
    const radius = 1.2 + i * 1.05;
    const g = new THREE.IcosahedronGeometry(radius, detail);
    const base = (g.getAttribute('position').array as Float32Array).slice();
    const mat = new THREE.MeshStandardMaterial({
      color: 0xe9e4d8, roughness: 0.75, metalness: 0.0, flatShading: true,
      transparent: true, opacity: 0.22 + i * 0.03, depthWrite: false, side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    scene.add(mesh);
    shells.push({
      mesh, geo: g, mat, base, radius,
      band: Math.min(6, Math.floor((i / (MAX_SHELLS - 1)) * 6)),
      spin: new THREE.Vector3(0.05 + i * 0.013, -0.04 - i * 0.017, 0.03 + (i % 2) * 0.02),
    });
  }

  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'reliquary' ? 'block' : 'none';
  });
  initialized = true;
}

function displaceShell(s: Shell, idx: number, warp: number): void {
  const attr = s.geo.getAttribute('position') as THREE.BufferAttribute;
  const arr = attr.array as Float32Array;
  const b = s.base;
  for (let v = 0; v < b.length; v += 3) {
    const x = b[v], y = b[v + 1], z = b[v + 2];
    let d = 0;
    for (let k = 0; k < 3; k++) {
      // each shell blends its own band with neighbours for continuity
      const band = Math.min(6, Math.max(0, s.band + k - 1 + (idx % 2)));
      const fi = band + 1;
      const dx = Math.sin(fi * 2.399 + idx), dy = Math.cos(fi * 1.7 + idx * 0.6), dz = Math.sin(fi * 3.1 + 0.5);
      d += ampSm[band] * Math.sin((x * dx + y * dy + z * dz) * (0.9 + fi * 0.28) / s.radius * 2.2 + time * (0.6 + fi * 0.18));
    }
    const len = Math.hypot(x, y, z) || 1;
    const k = 1 + (d * warp * 0.22);
    arr[v] = x * k; arr[v + 1] = y * k; arr[v + 2] = z * k;
    void len;
  }
  attr.needsUpdate = true;
}

function updateCamera(camT: number, dt: number): void {
  if (!camera) return;
  const bass = (ampSm[0] + ampSm[1]) * 0.5;
  orbitAngle += (0.003 + bass * 0.005 + orbitVel) * dt;
  if (camT < 0.34) {
    const dist = 11 + Math.sin(time * 0.2) * 1.5 - bass * 1.2;
    wantPos.set(Math.sin(orbitAngle) * dist, 1.8 + Math.sin(time * 0.15) * 1.4, Math.cos(orbitAngle) * dist);
    wantTarget.set(0, 0, 0);
  } else if (camT < 0.67) {
    // dolly breathing between outside the outer shell and the hollow centre
    const dist = 1.6 + (0.5 + 0.5 * Math.sin(time * 0.16)) * 9.5;
    wantPos.set(Math.sin(orbitAngle) * dist, 0.6 + Math.sin(time * 0.3) * 0.4, Math.cos(orbitAngle) * dist);
    wantTarget.set(Math.sin(orbitAngle + 2.4) * 2, 0, Math.cos(orbitAngle + 2.4) * 2);
  } else {
    const f = Math.floor(beatIdx / 8) % 4;
    if (f === 0) { wantPos.set(9, 2, 9); wantTarget.set(0, 0, 0); }
    else if (f === 1) { wantPos.set(0.4, 0.3, 2.2); wantTarget.set(0, 0.2, -5); }
    else if (f === 2) { wantPos.set(0.01, 13, 0.01); wantTarget.set(0, 0, 0); }
    else { wantPos.set(-4, -3.2, 6); wantTarget.set(0, 0.8, 0); }
  }
  const hardCut = camT >= 0.67;
  const e = hardCut ? 1 : Math.min(1, 0.08 * dt);
  camPos.lerp(wantPos, e);
  camTarget.lerp(wantTarget, e);
  camera.position.copy(camPos).add(new THREE.Vector3(
    Math.sin(time * 1.3) * 0.06, Math.cos(time * 1.1) * 0.05, 0));
  camera.up.set(0, 1, 0);
  camera.lookAt(camTarget);
}

export function drawReliquary(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !camera || !coreLight || !keyLight || !coreMat) return;

  const w = window.innerWidth, h = window.innerHeight;
  if (threeCanvas && (threeCanvas.width !== Math.floor(w * renderer.getPixelRatio()))) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  const cfg = store.config;
  const layersT = cfg.reliquaryLayers ?? 0.6;
  const warpT = cfg.reliquaryWarp ?? 0.6;
  const camT = cfg.reliquaryCamera ?? 0.2;
  const count = 2 + Math.round(layersT * (MAX_SHELLS - 2));

  time += dt * 0.016;
  const { amps } = getBandAverages(7);
  for (let i = 0; i < 7; i++) ampSm[i] += ((amps[i] ?? 0) - ampSm[i]) * Math.min(1, 0.12 * dt);

  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const adj = audioEngine.getPlaybackPosition() - state.beatOffset;
    const idx = adj >= 0 ? Math.floor(adj / state.beatIntervalSec) : -1;
    if (idx > lastBeatIndex) { lastBeatIndex = idx; beatIdx = Math.max(0, idx); beatKick = 1; orbitVel += 0.015; }
  }
  beatKick *= Math.pow(0.92, dt);
  orbitVel *= Math.pow(0.97, dt);

  const warp = 0.3 + warpT * 2.2 + beatKick * 0.3;
  for (let i = 0; i < MAX_SHELLS; i++) {
    const s = shells[i];
    s.mesh.visible = i < count;
    if (!s.mesh.visible) continue;
    // distribute active shells' radii to fill the same volume regardless of count
    const sc = (1.2 + (i / Math.max(1, count - 1)) * (MAX_SHELLS - 1) * 1.05) / s.radius;
    s.mesh.scale.setScalar(sc);
    s.mesh.rotation.x += s.spin.x * dt * 0.016;
    s.mesh.rotation.y += s.spin.y * dt * 0.016 * (1 + ampSm[s.band]);
    s.mesh.rotation.z += s.spin.z * dt * 0.016;
    displaceShell(s, i, warp);
  }

  const bass = (ampSm[0] + ampSm[1]) * 0.5;
  coreLight.intensity = 30 + bass * 90 + beatKick * 40;
  coreMat.color.setRGB(0.2 + bass * 0.5, 0.35 + bass * 0.4, 1.0);
  keyLight.position.set(Math.cos(time * 0.3) * 6, 7, Math.sin(time * 0.3) * 6);
  keyLight.intensity = 1.8 + beatKick * 0.8;

  updateCamera(camT, dt);
  renderer.render(scene, camera);
}

export function resetReliquary(): void {
  lastBeatIndex = -1;
  beatIdx = 0;
  beatKick = 0;
  orbitVel = 0;
  ampSm.fill(0);
}

export function disposeReliquary(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;
  for (const s of shells) {
    scene?.remove(s.mesh);
    s.geo.dispose();
    s.mat.dispose();
  }
  shells.length = 0;
  coreGeo?.dispose();
  coreMat?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();
  threeCanvas = null; renderer = null; scene = null; camera = null;
  coreGeo = null; coreMat = null; coreLight = null; keyLight = null;
  time = 0; lastBeatIndex = -1; beatIdx = 0; beatKick = 0; orbitAngle = 0; orbitVel = 0;
  ampSm.fill(0);
  initialized = false;
}
