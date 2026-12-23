/**
 * Vessel: three interleaved helical staircases of matte copper treads climb a
 * flared, bowl-shaped stairwell (an architectural interior, not a radial
 * pattern). Treads are InstancedMesh boxes; bottom of the well = sub-bass,
 * top = brilliance. Each band continuously pushes its treads outward along a
 * travelling wave and tilts them about their tangent, so the whole structure
 * breathes and ripples. The assembly turns on its axis so the climb feels
 * endless; a warm point light rides up the well with the amplitude. Beats only
 * add a decaying kick to spin speed, light and FOV — nothing snaps.
 * Camera (structural slider): first-person from the foot of the well looking up
 * the shaft → outside orbit looking in → top-down looking into the bowl.
 * Palette: copper treads, near-black void, one warm light + cool ambient.
 * Inspired by Thomas Heatherwick's "Vessel" (Hudson Yards, New York, 2019;
 * https://www.heatherwick.com/project/vessel/), a honeycomb of 154 flights of stairs.
 *
 * Sliders: Turns (structural: helix tightness), Sway (audio displacement),
 * Camera (structural: framing), Warmth (light colour temperature).
 */

import * as THREE from 'three';
import { store } from '../state/store';
import { getBandAverages } from './helpers';
import { audioEngine } from '../audio/engine';
import { isMobile } from '../utils/constants';

const STRANDS = 3;
const STEPS = isMobile ? 56 : 120;
const COUNT = STRANDS * STEPS;
const RISE = 0.5;
const H = STEPS * RISE;

let initialized = false;
let threeCanvas: HTMLCanvasElement | null = null;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let geo: THREE.BoxGeometry | null = null;
let mat: THREE.MeshStandardMaterial | null = null;
let mesh: THREE.InstancedMesh | null = null;
let keyLight: THREE.PointLight | null = null;
let fillLight: THREE.HemisphereLight | null = null;
let vizModeUnsub: (() => void) | null = null;

let time = 0;
let spin = 0;
let lastBeatIndex = -1;
let beatKick = 0;
let turnsSm = 0.4;
const ampSm = new Float32Array(7);
const radialOff = new Float32Array(COUNT);
const tiltCur = new Float32Array(COUNT);
const camPos = new THREE.Vector3(0, -H * 0.4, 1);
const camTarget = new THREE.Vector3(0, H * 0.5, 0);
const wantPos = new THREE.Vector3();
const wantTarget = new THREE.Vector3();
const dummy = new THREE.Object3D();
const qY = new THREE.Quaternion();
const qZ = new THREE.Quaternion();
const AX_Y = new THREE.Vector3(0, 1, 0);
const AX_Z = new THREE.Vector3(0, 0, 1);
const colA = new THREE.Color();
const colB = new THREE.Color();

function bandAt(frac: number): number {
  const f = Math.min(Math.max(frac, 0), 1) * 6;
  const i = Math.min(5, Math.floor(f));
  return ampSm[i] + (ampSm[i + 1] - ampSm[i]) * (f - i);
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
  scene.background = new THREE.Color(0x060504);
  scene.fog = new THREE.FogExp2(0x060504, 0.012);
  camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 400);

  geo = new THREE.BoxGeometry(2.6, 0.16, 1.5);
  mat = new THREE.MeshStandardMaterial({ color: 0xb8683a, roughness: 0.62, metalness: 0.55 });
  mesh = new THREE.InstancedMesh(geo, mat, COUNT);
  mesh.frustumCulled = false;
  scene.add(mesh);

  keyLight = new THREE.PointLight(0xffc27a, 900, 90, 1.6);
  scene.add(keyLight);
  fillLight = new THREE.HemisphereLight(0x6c7f99, 0x120a06, 0.55);
  scene.add(fillLight);

  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'vessel' ? 'block' : 'none';
  });
  initialized = true;
}

function updateCamera(v: number, dt: number): void {
  if (!camera) return;
  const orbit = time * 0.15;
  const inside = { p: [Math.sin(time * 0.3) * 1.2, -H * 0.42, 1.0], t: [0, H * 0.5, 0] };
  const out = { p: [Math.cos(orbit) * 34, 2 + Math.sin(time * 0.2) * 5, Math.sin(orbit) * 34], t: [0, 0, 0] };
  const top = { p: [2, H * 0.75, 4], t: [0, -H * 0.4, 0] };
  const a = v < 0.5 ? inside : out, b = v < 0.5 ? out : top;
  const f = v < 0.5 ? v * 2 : (v - 0.5) * 2;
  const s = f * f * (3 - 2 * f);
  wantPos.set(a.p[0] + (b.p[0] - a.p[0]) * s, a.p[1] + (b.p[1] - a.p[1]) * s, a.p[2] + (b.p[2] - a.p[2]) * s);
  wantTarget.set(a.t[0] + (b.t[0] - a.t[0]) * s, a.t[1] + (b.t[1] - a.t[1]) * s, a.t[2] + (b.t[2] - a.t[2]) * s);
  const e = Math.min(1, 0.05 * dt);
  camPos.lerp(wantPos, e);
  camTarget.lerp(wantTarget, e);
  camera.position.copy(camPos);
  camera.position.x += Math.sin(time * 1.3) * 0.12;
  camera.position.y += Math.cos(time * 0.8) * 0.1;
  camera.up.set(Math.sin(time * 0.11) * 0.15 * (1 - v), 1, 0);
  camera.lookAt(camTarget);
  camera.fov = 60 + beatKick * 5;
  camera.updateProjectionMatrix();
}

export function drawVessel(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !camera || !mesh || !keyLight || !mat) return;

  const w = window.innerWidth, h = window.innerHeight;
  if (threeCanvas && threeCanvas.width !== Math.floor(w * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  const cfg = store.config;
  const turns = cfg.vesselTurns ?? 0.4;
  const sway = cfg.vesselSway ?? 0.6;
  const camV = cfg.vesselCamera ?? 0.1;
  const warmth = cfg.vesselWarmth ?? 0.6;

  time += dt * 0.016;
  const { amps } = getBandAverages(7);
  for (let i = 0; i < 7; i++) ampSm[i] += ((amps[i] ?? 0) - ampSm[i]) * Math.min(1, 0.1 * dt);

  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const adj = audioEngine.getPlaybackPosition() - state.beatOffset;
    const idx = adj >= 0 ? Math.floor(adj / state.beatIntervalSec) : -1;
    if (idx > lastBeatIndex) { lastBeatIndex = idx; beatKick = 1; }
  }
  beatKick *= Math.pow(0.92, dt);

  const energy = (ampSm[0] + ampSm[1] + ampSm[2] + ampSm[3]) * 0.25;
  spin += (0.12 + energy * 0.35 + beatKick * 0.25) * dt * 0.0167;
  turnsSm += (turns - turnsSm) * Math.min(1, 0.04 * dt);
  const dTheta = 0.1 + turnsSm * 0.3;

  for (let s = 0; s < STRANDS; s++) {
    for (let i = 0; i < STEPS; i++) {
      const idx = s * STEPS + i;
      const frac = i / (STEPS - 1);
      const amp = bandAt(frac);
      const theta = i * dTheta + spin + (s * Math.PI * 2) / STRANDS;
      const wave = 0.55 + 0.45 * Math.sin(theta * 2.0 - time * 1.4 + frac * 9);
      const targetOff = amp * wave * (1.2 + sway * 5.5) + beatKick * 0.4 * sway;
      const targetTilt = (amp - 0.25) * wave * sway * 0.9;
      radialOff[idx] += (targetOff - radialOff[idx]) * Math.min(1, 0.12 * dt);
      tiltCur[idx] += (targetTilt - tiltCur[idx]) * Math.min(1, 0.1 * dt);

      const flare = frac * frac * (1.6 - 0.6 * frac);
      const R = 5.2 + flare * 5.5 + radialOff[idx];
      const y = (i - STEPS / 2) * RISE;
      dummy.position.set(Math.cos(theta) * R, y, Math.sin(theta) * R);
      qY.setFromAxisAngle(AX_Y, -theta);
      qZ.setFromAxisAngle(AX_Z, tiltCur[idx]);
      dummy.quaternion.copy(qY).multiply(qZ);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
    }
  }
  mesh.instanceMatrix.needsUpdate = true;

  // warm light rides up and down the shaft with the music
  const ly = Math.sin(time * 0.35) * H * 0.3 + (energy - 0.2) * 6;
  keyLight.position.set(Math.cos(time * 0.6) * 2, ly, Math.sin(time * 0.6) * 2);
  keyLight.intensity = 700 + energy * 1400 + beatKick * 500;
  colA.set(0xaec4ff); colB.set(0xffb060);
  keyLight.color.copy(colA).lerp(colB, warmth);
  if (fillLight) fillLight.intensity = 0.4 + warmth * 0.15;
  mat.emissive.copy(colB).multiplyScalar(0.03 + energy * 0.08);

  updateCamera(camV, dt);
  renderer.render(scene, camera);
}

export function resetVessel(): void {
  lastBeatIndex = -1;
  beatKick = 0;
  ampSm.fill(0);
  radialOff.fill(0);
  tiltCur.fill(0);
}

export function disposeVessel(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;
  mesh?.dispose();
  geo?.dispose();
  mat?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();
  threeCanvas = null; renderer = null; scene = null; camera = null;
  geo = null; mat = null; mesh = null; keyLight = null; fillLight = null;
  time = 0; spin = 0; lastBeatIndex = -1; beatKick = 0; turnsSm = 0.4;
  ampSm.fill(0); radialOff.fill(0); tiltCur.fill(0);
  initialized = false;
}
