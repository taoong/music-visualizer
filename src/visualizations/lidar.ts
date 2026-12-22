/**
 * Lidar: a first-person-ish aerial scan of a point-cloud landscape. ~100k
 * monochrome points laid out in scan-line rows flow toward the camera over a
 * terrain whose ridges are displaced in the vertex shader by 7 audio bands
 * (sub-bass = left strip → brilliance = right strip). A single scan head at
 * z=0 paints the terrain: points light up as they pass it (one orange accent
 * line) and fade out behind it at a rate set by Persist; ahead of the head the
 * land is barely-there dark. Bone-white points on black, one accent colour —
 * no rainbow, no glow stack, no radial symmetry. Beats add a decaying kick to
 * travel speed, camera dip and FOV; every other parameter eases continuously.
 * Camera: low grazing chase → oblique → top-down survey (Vantage slider) with
 * handheld drift.
 * Inspired by Radiohead "House of Cards" (2008, Aaron Koblin / James Frost,
 * Velodyne LIDAR + Geometric Informatics scans;
 * https://en.wikipedia.org/wiki/House_of_Cards_(Radiohead_song)).
 *
 * Sliders: Density (structural: points per scan line), Relief (terrain
 * displacement), Persist (scan afterglow), Vantage (structural: camera framing).
 */

import * as THREE from 'three';
import { store } from '../state/store';
import { getBandAverages } from './helpers';
import { audioEngine } from '../audio/engine';
import { isMobile } from '../utils/constants';

const POINT_COUNT = isMobile ? 28000 : 110000;
const FIELD_W = 120;
const FIELD_L = 120;
const ROW_STEP = 0.5;

let initialized = false;
let threeCanvas: HTMLCanvasElement | null = null;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let geo: THREE.BufferGeometry | null = null;
let mat: THREE.ShaderMaterial | null = null;
let vizModeUnsub: (() => void) | null = null;

let time = 0;
let travel = 0;
let lastBeatIndex = -1;
let beatKick = 0;
const ampSm = new Float32Array(7);
const camPos = new THREE.Vector3(0, 4, 32);
const camTarget = new THREE.Vector3(0, 2, -30);
const wantPos = new THREE.Vector3();
const wantTarget = new THREE.Vector3();

const uniforms = {
  uTravel: { value: 0 },
  uTime: { value: 0 },
  uBands: { value: new Array(7).fill(0) as number[] },
  uRelief: { value: 1 },
  uDecay: { value: 0.1 },
  uSize: { value: 1 },
  uKick: { value: 0 },
};

const VERT = /* glsl */`
  uniform float uTravel;
  uniform float uTime;
  uniform float uBands[7];
  uniform float uRelief;
  uniform float uDecay;
  uniform float uSize;
  uniform float uKick;
  varying float vLight;
  varying float vAccent;
  varying float vShade;

  const float L = ${FIELD_L.toFixed(1)};

  float terrain(float x, float nz) {
    float base = sin(x * 0.07 + nz * 0.05) * sin(nz * 0.09 - x * 0.03) * 2.6
               + sin(x * 0.21 + nz * 0.17 + 1.3) * 0.9
               + sin(nz * 0.33 - x * 0.19) * 0.35;
    float ridge = 0.0;
    for (int b = 0; b < 7; b++) {
      float xb = -48.0 + float(b) * 16.0;
      float g = exp(-pow((x - xb) / 8.5, 2.0));
      float fb = float(b);
      float wob = 0.55 + 0.45 * sin(nz * (0.12 + fb * 0.045) + fb * 1.7 + uTime * (0.5 + fb * 0.12));
      ridge += uBands[b] * g * wob;
    }
    return base + ridge * 15.0 * uRelief;
  }

  void main() {
    float zw = mod(position.z + uTravel, L);
    float z = zw - L * 0.75;            // scan head at z = 0, camera side is +z
    float nz = position.z + uTravel;    // continuous noise coordinate
    float h = terrain(position.x, nz);
    vec3 p = vec3(position.x, h, z);

    // lit once past the head, decaying toward the camera
    float lit = z >= 0.0 ? exp(-z * uDecay) : 0.0;
    float head = exp(-pow(z / 1.1, 2.0));
    vLight = 0.05 + lit * 0.95;
    vAccent = head;
    vShade = clamp(0.45 + h * 0.06, 0.15, 1.0);

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float dist = -mv.z;
    vLight *= exp(-dist * 0.011);
    gl_PointSize = clamp(uSize * (160.0 / max(dist, 1.0)) * (1.0 + head * 1.4 + uKick * 0.3), 1.0, 7.0);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAG = /* glsl */`
  varying float vLight;
  varying float vAccent;
  varying float vShade;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    float d = dot(c, c);
    if (d > 0.25) discard;
    vec3 bone = vec3(0.91, 0.89, 0.83) * vShade;
    vec3 accent = vec3(1.0, 0.42, 0.12);
    vec3 col = mix(bone, accent, clamp(vAccent, 0.0, 1.0));
    float a = clamp(vLight + vAccent * 0.9, 0.0, 1.0) * (1.0 - d * 3.0);
    gl_FragColor = vec4(col * a, a);
  }
`;

function setup(): void {
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: false, alpha: false });
  renderer.setPixelRatio(isMobile ? 1.0 : Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050506);
  camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 400);

  // Points in scan-line rows; random order so a draw-range prefix is a uniform thinning
  const pos = new Float32Array(POINT_COUNT * 3);
  const rows = Math.floor(FIELD_L / ROW_STEP);
  for (let i = 0; i < POINT_COUNT; i++) {
    pos[i * 3] = (Math.random() - 0.5) * FIELD_W;
    pos[i * 3 + 1] = 0;
    pos[i * 3 + 2] = Math.floor(Math.random() * rows) * ROW_STEP;
  }
  geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  mat = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);

  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'lidar' ? 'block' : 'none';
  });
  initialized = true;
}

function updateCamera(v: number, dt: number): void {
  if (!camera) return;
  const sway = Math.sin(time * 0.2) * 10 * (1 - v * 0.6);
  // continuous blend: low grazing chase (v=0) → oblique (0.5) → top-down (1)
  const low = { p: [sway, 3.5 - beatKick * 0.8, 32], t: [sway * 0.3, 3, -30] };
  const mid = { p: [sway, 22, 30], t: [0, 0, -18] };
  const top = { p: [sway * 0.5, 78, 14], t: [0, 0, -10] };
  const a = v < 0.5 ? low : mid, b = v < 0.5 ? mid : top;
  const f = v < 0.5 ? v * 2 : (v - 0.5) * 2;
  wantPos.set(a.p[0] + (b.p[0] - a.p[0]) * f, a.p[1] + (b.p[1] - a.p[1]) * f, a.p[2] + (b.p[2] - a.p[2]) * f);
  wantTarget.set(a.t[0] + (b.t[0] - a.t[0]) * f, a.t[1] + (b.t[1] - a.t[1]) * f, a.t[2] + (b.t[2] - a.t[2]) * f);
  const e = Math.min(1, 0.06 * dt);
  camPos.lerp(wantPos, e);
  camTarget.lerp(wantTarget, e);
  camera.position.copy(camPos);
  camera.position.x += Math.sin(time * 1.1) * 0.15;
  camera.position.y += Math.cos(time * 0.9) * 0.12;
  camera.up.set(0, 1, 0);
  camera.lookAt(camTarget);
  camera.rotateZ(Math.sin(time * 0.37) * 0.025 * (1 - v));
  camera.fov = 52 + beatKick * 4;
  camera.updateProjectionMatrix();
}

export function drawLidar(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !camera || !geo) return;

  const w = window.innerWidth, h = window.innerHeight;
  if (threeCanvas && threeCanvas.width !== Math.floor(w * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  const cfg = store.config;
  const density = cfg.lidarDensity ?? 0.7;
  const relief = cfg.lidarRelief ?? 0.6;
  const persist = cfg.lidarPersist ?? 0.5;
  const vantage = cfg.lidarVantage ?? 0.25;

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

  const bass = (ampSm[0] + ampSm[1]) * 0.5;
  travel += (7 + bass * 14 + beatKick * 12) * dt * 0.0167;
  geo.setDrawRange(0, Math.floor(POINT_COUNT * (0.12 + density * 0.88)));

  uniforms.uTravel.value = travel;
  uniforms.uTime.value = time;
  for (let i = 0; i < 7; i++) uniforms.uBands.value[i] = ampSm[i];
  uniforms.uRelief.value = 0.25 + relief * 1.5 + beatKick * 0.15;
  uniforms.uDecay.value = 0.32 - persist * 0.29;
  uniforms.uSize.value = (isMobile ? 0.9 : 1.0) * (renderer.getPixelRatio());
  uniforms.uKick.value = beatKick;

  updateCamera(vantage, dt);
  renderer.render(scene, camera);
}

export function resetLidar(): void {
  lastBeatIndex = -1;
  beatKick = 0;
  ampSm.fill(0);
}

export function disposeLidar(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;
  geo?.dispose();
  mat?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();
  threeCanvas = null; renderer = null; scene = null; camera = null; geo = null; mat = null;
  time = 0; travel = 0; lastBeatIndex = -1; beatKick = 0;
  ampSm.fill(0);
  initialized = false;
}
