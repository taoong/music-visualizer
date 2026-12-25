/**
 * Pleat: a single large sheet of matte white paper folded by sound.
 * A dense PlaneGeometry is creased in a custom vertex shader: triangle-wave
 * fold functions (parallel accordion → herringbone → egg-box diamond) are
 * blended by the Crease slider, and the 7 freq bands (sub-bass=left →
 * brilliance=right, Gaussian-weighted across the sheet) set how deep each part
 * of the sheet is folded. Fold phase flows continuously; beats only launch a
 * travelling ripple that rides on top of the flowing fold.
 * Look: flat-shaded (derivative normals) paper white under one raking warm key
 * and a cool fill, charcoal ground, a single vermilion accent that appears only
 * in the deepest valley creases. No glow, no rainbow.
 * Camera (structural): isometric orthographic / low raking perspective /
 * top-down orthographic / auto-cut between them every 16 beats.
 * Inspired by Tomohiro Tachi's computational origami "Origamizer"
 * (https://origami.c.u-tokyo.ac.jp/~tachi/software/) and Paul Jackson's folded
 * paper tessellations.
 *
 * Sliders: Crease (structural fold pattern), Depth (fold amplitude), Camera (structural).
 */

import * as THREE from 'three';
import { store } from '../state/store';
import { getBandAverages } from './helpers';
import { audioEngine } from '../audio/engine';
import { isMobile } from '../utils/constants';

const SEG = isMobile ? 90 : 220;
const SIZE = 30;

let initialized = false;
let threeCanvas: HTMLCanvasElement | null = null;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let persp: THREE.PerspectiveCamera | null = null;
let ortho: THREE.OrthographicCamera | null = null;
let geo: THREE.PlaneGeometry | null = null;
let mat: THREE.ShaderMaterial | null = null;
let mesh: THREE.Mesh | null = null;
let vizModeUnsub: (() => void) | null = null;

let time = 0;
let phase = 0;
let lastBeatIndex = -1;
let beatKick = 0;
let wave = 0;
let cutIndex = 0;
let beatCount = 0;
const ampSm = new Float32Array(7);
let creaseSm = 0.2;
let depthSm = 0.6;

const VERT = /* glsl */ `
uniform float uBands[7];
uniform float uPhase;
uniform float uCrease;
uniform float uDepth;
uniform float uWave;
uniform float uKick;
varying vec3 vPos;
varying float vH;

float tri(float t) { return abs(fract(t) - 0.5) * 2.0; }

float heightAt(vec2 p) {
  float nx = p.x / ${(SIZE / 2).toFixed(1)};
  float a = 0.0, wsum = 0.0;
  for (int i = 0; i < 7; i++) {
    float c = float(i) / 6.0 * 2.0 - 1.0;
    float dx = (nx - c) * 3.2;
    float w = exp(-dx * dx);
    a += uBands[i] * w; wsum += w;
  }
  a /= max(wsum, 0.001);
  float f = 0.55;
  float parallel = tri(p.y * f + uPhase);
  float herring  = tri(p.y * f + abs(p.x) * 0.32 + uPhase);
  float u = (p.x + p.y) * f * 0.7, v = (p.x - p.y) * f * 0.7;
  float eggbox = (tri(u + uPhase * 0.5) + tri(v - uPhase * 0.5)) * 0.5;
  float fold = mix(mix(parallel, herring, clamp(uCrease * 2.0, 0.0, 1.0)),
                   eggbox, clamp(uCrease * 2.0 - 1.0, 0.0, 1.0));
  float amp = (0.25 + a * 1.9) * uDepth;
  float h = (fold - 0.5) * amp * 3.2;
  float d = length(p) - uWave;
  h += uKick * exp(-d * d * 0.05) * 1.4 * (0.5 + fold);
  return h;
}

void main() {
  vec3 p = position;
  float h = heightAt(p.xy);
  vH = h;
  // plane is XY; displace along Z, then rotate onto the ground in the scene
  vec3 q = vec3(p.xy, h);
  vPos = q;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.0);
}
`;

const FRAG = /* glsl */ `
precision highp float;
uniform vec3 uKeyDir;
uniform vec3 uKeyCol;
uniform vec3 uFillCol;
uniform vec3 uBg;
uniform float uDepth;
varying vec3 vPos;
varying float vH;

void main() {
  vec3 n = normalize(cross(dFdx(vPos), dFdy(vPos)));
  if (!gl_FrontFacing) n = -n;
  float key = max(dot(n, normalize(uKeyDir)), 0.0);
  float fill = max(dot(n, normalize(vec3(-0.6, 0.3, 0.7))), 0.0) * 0.35;
  vec3 paper = vec3(0.93, 0.915, 0.88);
  vec3 col = paper * (uKeyCol * key * 0.95 + uFillCol * fill + 0.08);
  float valley = smoothstep(-0.55 * uDepth - 0.2, -1.3 * uDepth - 0.4, vH);
  col = mix(col, vec3(0.86, 0.2, 0.1) * (0.4 + key * 0.6), valley * 0.85);
  float edge = max(abs(vPos.x), abs(vPos.y)) / ${(SIZE / 2).toFixed(1)};
  col = mix(col, uBg, smoothstep(0.985, 1.0, edge));
  gl_FragColor = vec4(col, 1.0);
}
`;

function setup(): void {
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: !isMobile, alpha: false });
  renderer.setPixelRatio(isMobile ? 1.0 : Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  scene = new THREE.Scene();
  const bg = new THREE.Color(0x0d0d0f);
  scene.background = bg;

  const aspect = window.innerWidth / window.innerHeight;
  persp = new THREE.PerspectiveCamera(50, aspect, 0.1, 300);
  ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 300);

  geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  const bands: number[] = new Array(7).fill(0);
  mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
    uniforms: {
      uBands: { value: bands },
      uPhase: { value: 0 },
      uCrease: { value: 0.2 },
      uDepth: { value: 0.6 },
      uWave: { value: -100 },
      uKick: { value: 0 },
      uKeyDir: { value: new THREE.Vector3(0.8, 0.25, 0.5) },
      uKeyCol: { value: new THREE.Color(1.0, 0.86, 0.68) },
      uFillCol: { value: new THREE.Color(0.55, 0.65, 0.9) },
      uBg: { value: bg },
    },
  });
  mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2; // lay the sheet flat; shader Z → world up
  mesh.frustumCulled = false;
  scene.add(mesh);

  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'pleat' ? 'block' : 'none';
  });
  initialized = true;
}

/** Resolve slider to a framing index: 0 iso, 1 low raking, 2 top-down. */
function framing(camSlider: number): number {
  if (camSlider < 0.25) return 0;
  if (camSlider < 0.5) return 1;
  if (camSlider < 0.75) return 2;
  return cutIndex % 3;
}

export function drawPleat(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !persp || !ortho || !mat) return;

  const w = window.innerWidth, h = window.innerHeight;
  const aspect = w / h;
  if (threeCanvas && threeCanvas.width !== Math.floor(w * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false);
    persp.aspect = aspect;
    persp.updateProjectionMatrix();
  }

  const cfg = store.config;
  const creaseT = cfg.pleatCrease ?? 0.2;
  const depthT = cfg.pleatDepth ?? 0.6;
  const camS = cfg.pleatCamera ?? 0.1;
  const ease = Math.min(1, 0.08 * dt);
  creaseSm += (creaseT - creaseSm) * ease;
  depthSm += (depthT - depthSm) * ease;

  time += dt * 0.016;
  const { amps } = getBandAverages(7);
  for (let i = 0; i < 7; i++) ampSm[i] += ((amps[i] ?? 0) - ampSm[i]) * Math.min(1, 0.15 * dt);

  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const adj = audioEngine.getPlaybackPosition() - state.beatOffset;
    const idx = adj >= 0 ? Math.floor(adj / state.beatIntervalSec) : -1;
    if (idx > lastBeatIndex) {
      lastBeatIndex = idx; beatKick = 1; wave = -4; beatCount++;
      if (beatCount % 16 === 0) cutIndex++;
    }
  }
  beatKick *= Math.pow(0.93, dt);
  wave += dt * 0.55;

  const energy = (ampSm[0] + ampSm[1] + ampSm[2] + ampSm[3]) / 4;
  phase += dt * 0.0167 * (0.12 + energy * 0.5 + beatKick * 0.25);

  const u = mat.uniforms;
  const arr = u.uBands.value as number[];
  for (let i = 0; i < 7; i++) arr[i] = ampSm[i];
  u.uPhase.value = phase;
  u.uCrease.value = creaseSm;
  u.uDepth.value = depthSm;
  u.uWave.value = wave;
  u.uKick.value = beatKick;
  (u.uKeyDir.value as THREE.Vector3).set(Math.cos(time * 0.25) * 0.9, 0.22 + 0.1 * Math.sin(time * 0.4), Math.sin(time * 0.25) * 0.9);

  const f = framing(camS);
  let cam: THREE.Camera;
  if (f === 1) {
    const a = time * 0.12;
    persp.position.set(Math.sin(a) * 26, 4.2 + Math.sin(time * 0.5) * 0.8 + energy * 1.5, Math.cos(a) * 26);
    persp.lookAt(0, 0.5, 0);
    persp.fov = 50 + beatKick * 3;
    persp.updateProjectionMatrix();
    cam = persp;
  } else {
    const span = f === 0 ? 24 : 19;
    ortho.left = -span * aspect / 2 * 1.1; ortho.right = span * aspect / 2 * 1.1;
    ortho.top = span / 2 * 1.1; ortho.bottom = -span / 2 * 1.1;
    ortho.zoom = 1 + beatKick * 0.03;
    ortho.updateProjectionMatrix();
    if (f === 0) {
      const a = Math.PI / 4 + Math.sin(time * 0.15) * 0.5;
      ortho.position.set(Math.sin(a) * 40, 30, Math.cos(a) * 40);
      ortho.up.set(0, 1, 0);
    } else {
      ortho.position.set(0.001, 60, 0);
      ortho.up.set(Math.sin(time * 0.1), 0, -Math.cos(time * 0.1));
    }
    ortho.lookAt(0, 0, 0);
    cam = ortho;
  }

  renderer.render(scene, cam);
}

export function resetPleat(): void {
  lastBeatIndex = -1;
  beatKick = 0;
  wave = -100;
  beatCount = 0;
  ampSm.fill(0);
}

export function disposePleat(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;
  geo?.dispose();
  mat?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();
  threeCanvas = null; renderer = null; scene = null; persp = null; ortho = null;
  geo = null; mat = null; mesh = null;
  time = 0; phase = 0; lastBeatIndex = -1; beatKick = 0; wave = 0; cutIndex = 0; beatCount = 0;
  ampSm.fill(0); creaseSm = 0.2; depthSm = 0.6;
  initialized = false;
}
