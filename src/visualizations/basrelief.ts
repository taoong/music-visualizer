/**
 * Bas-Relief — ping-pong FBO height field sculpted by audio
 *
 * A dark stone surface continuously accumulates energy from 7 audio-driven
 * Gaussian sources orbiting on a heptagon; the height field feeds back into
 * itself with configurable decay so loud passages build lasting topology.
 * A warm raking amber key light reveals the relief; a cool steel fill from
 * the opposite side adds depth. No rainbow, no neon glow.
 *
 * Inspired by Ben Laposky "Oscillons" (1952) and TouchDesigner Displace TOP
 * + Feedback TOP feedback-heightfield patterns.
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
let vizModeUnsub: (() => void) | null = null;

let fboA: THREE.WebGLRenderTarget | null = null;
let fboB: THREE.WebGLRenderTarget | null = null;
let fbScene: THREE.Scene | null = null;
let fbCamera: THREE.OrthographicCamera | null = null;
let fbMat: THREE.ShaderMaterial | null = null;
let fbMesh: THREE.Mesh | null = null;

let terrainMesh: THREE.Mesh | null = null;
let terrainMat: THREE.ShaderMaterial | null = null;
let currentSegments = -1;

// Uniform references — declared as plain objects so they can be shared across
// ShaderMaterial instances and mutated in-place each frame.
const uPrevTex:   THREE.IUniform<THREE.Texture | null> = { value: null };
const uBands:     THREE.IUniform<number[]>              = { value: new Array(7).fill(0) as number[] };
const uAngles:    THREE.IUniform<number[]>              = { value: Array.from({ length: 7 }, (_, i) => (i / 7) * Math.PI * 2) };
const uDecay:     THREE.IUniform<number>                = { value: 0.92 };
const uBeatKick:  THREE.IUniform<number>                = { value: 0 };
const uHeightMap: THREE.IUniform<THREE.Texture | null>  = { value: null };
const uDispScale: THREE.IUniform<number>                = { value: 8.0 };

const FBO_SIZE = isMobile ? 64 : 128;

let cameraTheta = 0;
let heptAngles  = Array.from({ length: 7 }, (_, i) => (i / 7) * Math.PI * 2);
let time        = 0;
let lastBeatIndex = -1;
let beatKick    = 0;

// ── GLSL shaders ──────────────────────────────────────────────────────────────

// Energy pass: accumulates Gaussian blobs per frequency band onto the FBO
const energyVert = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const energyFrag = /* glsl */`
uniform sampler2D uPrevTex;
uniform float uBands[7];
uniform float uAngles[7];
uniform float uDecay;
uniform float uBeatKick;
varying vec2 vUv;

void main() {
  float prev = texture2D(uPrevTex, vUv).r * uDecay;
  float energy = 0.0;
  for (int i = 0; i < 7; i++) {
    float ang = uAngles[i];
    vec2 center = vec2(0.5 + 0.32 * cos(ang), 0.5 + 0.32 * sin(ang));
    // sub-bass sigma wide (0.12), brilliance sigma narrow (0.048)
    float sigma = 0.12 - float(i) * 0.012;
    vec2 d = vUv - center;
    energy += exp(-dot(d, d) / (2.0 * sigma * sigma)) * uBands[i] * 0.4;
  }
  energy += uBeatKick * 0.06;
  float h = clamp(prev + energy, 0.0, 1.0);
  gl_FragColor = vec4(h, h, h, 1.0);
}
`;

// Terrain: vertex displacement from height map; dFdx/dFdy fragment normals
const terrainVert = /* glsl */`
uniform sampler2D uHeightMap;
uniform float uDispScale;
varying vec3 vWorldPos;

void main() {
  float h = texture2D(uHeightMap, uv).r;
  vec3 displaced = position + normal * h * uDispScale;
  vWorldPos = (modelMatrix * vec4(displaced, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
}
`;

const terrainFrag = /* glsl */`
uniform vec3 uKeyDir;
uniform vec3 uFillDir;
varying vec3 vWorldPos;

void main() {
  vec3 dx = dFdx(vWorldPos);
  vec3 dz = dFdy(vWorldPos);
  vec3 N = normalize(cross(dx, dz));
  vec3 keyColor  = vec3(1.00, 0.82, 0.50);
  vec3 fillColor = vec3(0.50, 0.60, 0.80);
  float keyDiff  = max(0.0, dot(N, normalize(uKeyDir)));
  float fillDiff = max(0.0, dot(N, normalize(uFillDir)));
  vec3 base  = vec3(0.22, 0.20, 0.19);
  vec3 color = base * (0.08 + keyColor * keyDiff * 1.4 + fillColor * fillDiff * 0.35);
  gl_FragColor = vec4(color, 1.0);
}
`;

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeFBO(): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(FBO_SIZE, FBO_SIZE, {
    minFilter:     THREE.LinearFilter,
    magFilter:     THREE.LinearFilter,
    format:        THREE.RGBAFormat,
    type:          THREE.HalfFloatType,
    depthBuffer:   false,
    stencilBuffer: false,
  });
}

function buildTerrain(resolution: number): void {
  const maxSegs = isMobile ? 30 : 100;
  const segs    = Math.round(20 + resolution * (maxSegs - 20));
  if (terrainMesh && scene) {
    scene.remove(terrainMesh);
    terrainMesh.geometry.dispose();
  }
  const geo = new THREE.PlaneGeometry(100, 100, segs, segs);
  geo.rotateX(-Math.PI / 2);            // lay flat in XZ plane (positions baked)
  terrainMesh    = new THREE.Mesh(geo, terrainMat!);
  terrainMesh.position.y = 0;
  scene!.add(terrainMesh);
  currentSegments = segs;
}

// ── Setup ─────────────────────────────────────────────────────────────────────

function setup(): void {
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: !isMobile, alpha: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.0 : 2.0));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.4;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.autoClear = false;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07080a);
  scene.fog = new THREE.FogExp2(0x07080a, 0.012);

  camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 500);
  camera.position.set(0, 25, 75);
  camera.lookAt(0, 0, 0);

  // ── FBO ping-pong ─────────────────────────────────────────────────────────
  fboA = makeFBO();
  fboB = makeFBO();

  fbScene  = new THREE.Scene();
  fbCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  uPrevTex.value  = fboA.texture;
  uBands.value    = new Array(7).fill(0) as number[];
  uAngles.value   = Array.from({ length: 7 }, (_, i) => (i / 7) * Math.PI * 2);
  uDecay.value    = 0.92;
  uBeatKick.value = 0;

  fbMat = new THREE.ShaderMaterial({
    vertexShader:   energyVert,
    fragmentShader: energyFrag,
    uniforms: { uPrevTex, uBands, uAngles, uDecay, uBeatKick },
  });
  fbMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fbMat);
  fbScene.add(fbMesh);

  // ── Terrain ───────────────────────────────────────────────────────────────
  uHeightMap.value = fboA.texture;
  uDispScale.value = 8.0;

  terrainMat = new THREE.ShaderMaterial({
    vertexShader:   terrainVert,
    fragmentShader: terrainFrag,
    uniforms: {
      uHeightMap,
      uDispScale,
      uKeyDir:  { value: new THREE.Vector3(5, 8, 4).normalize() },
      uFillDir: { value: new THREE.Vector3(-4, 3, -5).normalize() },
    },
    side: THREE.FrontSide,
  });

  buildTerrain(store.config.basReliefResolution);

  // ── Post-processing ───────────────────────────────────────────────────────
  const res = new THREE.Vector2(window.innerWidth, window.innerHeight);
  composer  = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  if (!isMobile) {
    composer.addPass(new UnrealBloomPass(res, 0.15, 0.4, 0.90));
  }
  composer.addPass(new OutputPass());

  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'basrelief' ? 'block' : 'none';
  });

  initialized = true;
}

// ── Draw (called by p5 draw loop at ~60fps) ───────────────────────────────────

export function drawBasRelief(_p: unknown, dt: number): void {
  if (!initialized) setup();

  time += dt * 0.016;
  const { amps } = getBandAverages(7);
  const cfg = store.config;

  // Resolution slider: structural — rebuild terrain when changed
  const targetSegs = Math.round(20 + cfg.basReliefResolution * (isMobile ? 10 : 80));
  if (targetSegs !== currentSegments) {
    buildTerrain(cfg.basReliefResolution);
  }

  // Update band uniforms
  for (let i = 0; i < 7; i++) uBands.value[i] = amps[i] ?? 0;

  // Rotate heptagon sources slowly, faster on loud bands
  for (let i = 0; i < 7; i++) {
    heptAngles[i] += dt * 0.00028 * (1.0 + (amps[i] ?? 0) * 0.4);
  }
  for (let i = 0; i < 7; i++) uAngles.value[i] = heptAngles[i];

  // Decay slider: 0.82 + decay * 0.17  (range 0.82–0.99)
  uDecay.value = 0.82 + cfg.basReliefDecay * 0.17;

  // Beat detection
  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos    = audioEngine.getPlaybackPosition();
    const adj    = pos - state.beatOffset;
    const beatIdx = adj >= 0 ? Math.floor(adj / state.beatIntervalSec) : -1;
    if (beatIdx > lastBeatIndex) {
      lastBeatIndex = beatIdx;
      beatKick      = 0.6;
    }
  }
  beatKick *= Math.pow(0.87, dt);
  uBeatKick.value = beatKick;

  // Depth slider: displacement scale 2–16 units
  uDispScale.value = 2.0 + cfg.basReliefDepth * 14.0;

  // Energy pass: inject into fboB, then swap
  if (renderer && fbScene && fbCamera && fboA && fboB) {
    uPrevTex.value = fboA.texture;
    renderer.setRenderTarget(fboB);
    renderer.clear();
    renderer.render(fbScene, fbCamera);
    renderer.setRenderTarget(null);
    const tmp = fboA;
    fboA = fboB;
    fboB = tmp;
    uHeightMap.value = fboA.texture;
  }

  // Camera: slow elliptical orbit at ~20° elevation with gentle sway
  cameraTheta += dt * 0.00018;
  if (camera) {
    const R = 75;
    camera.position.x = Math.sin(cameraTheta) * R;
    camera.position.y = 25.0 + Math.sin(time * 0.15) * 3.0;
    camera.position.z = Math.cos(cameraTheta) * R;
    camera.lookAt(0, 2, 0);
  }

  if (composer && renderer) {
    renderer.clear();
    composer.render();
  }
}

// ── Reset (resize) ────────────────────────────────────────────────────────────

export function resetBasRelief(): void {
  if (!initialized) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer?.setSize(w, h);
  if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
  composer?.setSize(w, h);
}

// ── Dispose ───────────────────────────────────────────────────────────────────

export function disposeBasRelief(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;

  fbMesh?.geometry.dispose();
  fbMat?.dispose();
  fbMesh = null;
  fbMat  = null;
  fboA?.dispose();
  fboB?.dispose();
  fboA     = null;
  fboB     = null;
  fbScene  = null;
  fbCamera = null;

  if (terrainMesh && scene) scene.remove(terrainMesh);
  terrainMesh?.geometry.dispose();
  terrainMat?.dispose();
  terrainMesh     = null;
  terrainMat      = null;
  currentSegments = -1;

  composer?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();
  threeCanvas = null;
  renderer    = null;
  scene       = null;
  camera      = null;
  composer    = null;

  time          = 0;
  cameraTheta   = 0;
  lastBeatIndex = -1;
  beatKick      = 0;
  heptAngles    = Array.from({ length: 7 }, (_, i) => (i / 7) * Math.PI * 2);
  initialized   = false;
}
