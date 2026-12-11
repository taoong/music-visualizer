/**
 * Akari — Noguchi paper lantern field
 * Camera floats through a dense field of luminous washi-paper lanterns in first-person;
 * internal amber glow rises and falls with each frequency band; warm cream paper diffuses
 * light inward; fog dissolves distant lanterns into the dark.
 * Inspired by Isamu Noguchi "Akari Light Sculptures" (1951–present, noguchi.org/museum/akari/).
 * Sliders: Density (lantern spacing structural), Warmth (cool blue-white → warm amber glow),
 *          Drift (camera speed and sway amplitude)
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { store } from '../state/store';
import { audioEngine } from '../audio/engine';
import { isMobile } from '../utils/constants';
import { getBandAverages } from './helpers';

// ── Module state ──────────────────────────────────────────────────────────────

let initialized = false;
let threeCanvas: HTMLCanvasElement | null = null;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let composer: EffectComposer | null = null;
let lanternMesh: THREE.InstancedMesh | null = null;
let mat: THREE.ShaderMaterial | null = null;
let vizModeUnsub: (() => void) | null = null;
let dummy: THREE.Object3D | null = null;

let time = 0;
let cameraProgress = 0;
let lastBeatIndex = -1;
let beatFlash = 0;

const LANTERN_COUNT = isMobile ? 60 : 160;
const FIELD_DEPTH = 60;

const basePositions: THREE.Vector3[] = [];
const bandIndices: number[] = [];
const swayPhases: number[] = [];
const scales: number[] = [];

// ── Shaders ───────────────────────────────────────────────────────────────────

const VERTEX_SHADER = /* glsl */`
  attribute mat4 instanceMatrix;
  attribute vec3 instanceColor;

  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec2 vUv;
  varying vec3 vInstColor;

  void main() {
    vInstColor = instanceColor;
    vUv = uv;

    vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);

    mat3 instNorm = mat3(instanceMatrix);
    vec3 n = instNorm * normal;
    n /= vec3(dot(instNorm[0], instNorm[0]), dot(instNorm[1], instNorm[1]), dot(instNorm[2], instNorm[2]));
    vNormal = normalize(mat3(normalMatrix) * n);

    vViewDir = normalize(cameraPosition - worldPos.xyz);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const FRAGMENT_SHADER = /* glsl */`
  uniform float uWarmth;

  varying vec3 vNormal;
  varying vec3 vViewDir;
  varying vec2 vUv;
  varying vec3 vInstColor;

  void main() {
    float amplitude = vInstColor.r;
    float beat      = vInstColor.b;

    // Warm cream paper base
    vec3 paperColor = vec3(0.93, 0.88, 0.76);

    // Rim shading: edges darken as paper wraps away from viewer
    float facing    = max(0.0, dot(vNormal, vViewDir));
    float rimFactor = 0.65 + facing * 0.35;

    // Subtle wire-rib pattern — 8 vertical bands
    float ribU = abs(fract(vUv.x * 8.0) - 0.5) * 2.0;
    rimFactor *= mix(0.80, 1.0, smoothstep(0.0, 0.08, ribU));

    // Glow colour: cool pale blue-white ↔ warm amber
    vec3 coolGlow = vec3(0.60, 0.72, 1.00);
    vec3 warmGlow = vec3(1.00, 0.68, 0.22);
    vec3 glowColor = mix(coolGlow, warmGlow, uWarmth);

    // Internal glow diffuses uniformly through paper
    float glow = amplitude * 1.8 + beat;

    vec3 color = paperColor * rimFactor + glowColor * glow;

    gl_FragColor = vec4(color, 1.0);
  }
`;

// ── Setup ─────────────────────────────────────────────────────────────────────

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

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060402);
  scene.fog = new THREE.FogExp2(0x060402, 0.022);

  camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 2.0, 12);

  // Lantern geometry — slightly elongated sphere
  const geo = new THREE.SphereGeometry(0.5, 8, 6);
  geo.scale(1.0, 1.4, 1.0);

  mat = new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    uniforms: {
      uWarmth: { value: 0.75 },
    },
  });

  lanternMesh = new THREE.InstancedMesh(geo, mat, LANTERN_COUNT);
  lanternMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  dummy = new THREE.Object3D();

  // Scatter lanterns and initialise instanceColor buffer
  basePositions.length = 0;
  bandIndices.length = 0;
  swayPhases.length = 0;
  scales.length = 0;

  for (let i = 0; i < LANTERN_COUNT; i++) {
    basePositions.push(new THREE.Vector3(
      (Math.random() - 0.5) * 16,
      Math.random() * 5,
      -(Math.random() * (FIELD_DEPTH - 2) + 2),
    ));
    bandIndices.push(Math.floor(Math.random() * 7));
    swayPhases.push(Math.random() * Math.PI * 2);
    scales.push(0.4 + Math.random() * 0.8);

    // Initialise instance matrix
    dummy.position.copy(basePositions[i]);
    dummy.scale.setScalar(scales[i]);
    dummy.updateMatrix();
    lanternMesh.setMatrixAt(i, dummy.matrix);

    // Initialise instance colour (creates the instanceColor buffer)
    lanternMesh.setColorAt(i, new THREE.Color(0, bandIndices[i] / 6, 0));
  }

  lanternMesh.instanceMatrix.needsUpdate = true;
  lanternMesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  lanternMesh.instanceColor!.needsUpdate = true;

  scene.add(lanternMesh);

  // Post-processing
  const res = new THREE.Vector2(window.innerWidth, window.innerHeight);
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  if (!isMobile) {
    composer.addPass(new UnrealBloomPass(res, 0.5, 0.5, 0.3));
  }
  composer.addPass(new OutputPass());

  // Hide canvas when switching away
  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'akari' ? 'block' : 'none';
  });

  initialized = true;
}

// ── Draw ──────────────────────────────────────────────────────────────────────

export function drawAkari(_p: unknown, dt: number): void {
  if (!initialized) setup();

  time += dt * 0.016;

  const driftSpeed = 0.2 + store.config.akariDrift * 0.6;
  cameraProgress += driftSpeed * dt * 0.016;

  // Beat detection
  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos = audioEngine.getPlaybackPosition();
    const adjusted = pos - state.beatOffset;
    const beatIdx = adjusted >= 0 ? Math.floor(adjusted / state.beatIntervalSec) : -1;
    if (beatIdx > lastBeatIndex) {
      lastBeatIndex = beatIdx;
      beatFlash = Math.min(beatFlash + 0.4, 1.0);
    }
  }
  beatFlash *= Math.pow(0.88, dt);

  // Camera float
  if (camera) {
    const swayAmt = 0.3 + store.config.akariDrift * 0.5;
    camera.position.z = 12 - (cameraProgress % FIELD_DEPTH);
    camera.position.x = Math.sin(time * 0.18) * swayAmt;
    camera.position.y = 2.0 + Math.sin(time * 0.27) * 0.3;
    camera.lookAt(
      camera.position.x * 0.4,
      camera.position.y - 0.1,
      camera.position.z - 8,
    );
  }

  // Update lanterns
  if (lanternMesh && dummy && camera) {
    const { amps } = getBandAverages(7);
    const spacing = 0.4 + (1.0 - store.config.akariDensity) * 1.2;
    const loopZ = cameraProgress % FIELD_DEPTH;

    for (let i = 0; i < LANTERN_COUNT; i++) {
      const amp = Math.min((amps[bandIndices[i]] ?? 0) * 1.2, 1.0);

      // Loop lantern Z relative to camera
      const rawZ = basePositions[i].z;
      const relZ = ((rawZ - loopZ * spacing) % FIELD_DEPTH + FIELD_DEPTH) % FIELD_DEPTH - 55;

      dummy.position.set(
        basePositions[i].x * spacing,
        basePositions[i].y + Math.sin(time * 0.9 + swayPhases[i]) * 0.08,
        camera.position.z + relZ,
      );
      dummy.rotation.y = Math.sin(time * 0.3 + swayPhases[i] * 0.5) * 0.08;
      dummy.scale.setScalar(scales[i]);
      dummy.updateMatrix();

      lanternMesh.setMatrixAt(i, dummy.matrix);
      lanternMesh.setColorAt(i, new THREE.Color(amp, bandIndices[i] / 6.0, Math.min(beatFlash, 1.0)));
    }

    lanternMesh.instanceMatrix.needsUpdate = true;
    lanternMesh.instanceColor!.needsUpdate = true;
  }

  // Warmth uniform
  if (mat) mat.uniforms.uWarmth.value = store.config.akariWarmth;

  if (composer) composer.render();
}

// ── Reset ─────────────────────────────────────────────────────────────────────

export function resetAkari(): void {
  if (!initialized) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer?.setSize(w, h);
  if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
  composer?.setSize(w, h);
}

// ── Dispose ───────────────────────────────────────────────────────────────────

export function disposeAkari(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;
  lanternMesh?.geometry.dispose();
  mat?.dispose();
  composer?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();

  threeCanvas = null; renderer = null; scene = null; camera = null;
  composer = null; lanternMesh = null; mat = null; dummy = null;

  time = 0; cameraProgress = 0; lastBeatIndex = -1; beatFlash = 0;
  basePositions.length = 0;
  bandIndices.length = 0;
  swayPhases.length = 0;
  scales.length = 0;

  initialized = false;
}
