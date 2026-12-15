/**
 * Datastream: (lazy) first-person descent through a cylindrical tunnel of luminous data panels;
 * N PlaneGeometry panels arranged in a ring around the camera; custom GLSL vertex shader
 * displaces horizontal rows proportional to 7 freq bands so the panels corrugate into
 * audio-relief terrain; near-monochrome: white scan lines on deep black with a subtle
 * warm/cool accent driven by bass/treble ratio; CRT scanline ShaderPass finish;
 * continuous CHOP-style camera fall with beat-kick impulse;
 * inspired by Ryoji Ikeda "data-cosm" (2025, 180 Studios London,
 * https://www.180studios.com/data-cosm) and "data-verse" trilogy;
 * sliders: Panels (ring column count 8–40 — structural), Descent (fall speed),
 * Distortion (vertex displacement amplitude); keyboard: F93
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { store } from '../state/store';
import { getBandAverages } from './helpers';
import { audioEngine } from '../audio/engine';
import { isMobile } from '../utils/constants';

// ── Module state ───────────────────────────────────────────────────────────────

let initialized = false;
let threeCanvas: HTMLCanvasElement | null = null;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let composer: EffectComposer | null = null;
let panelGroup: THREE.Group | null = null;
let panelMeshes: THREE.Mesh[] = [];
let panelMats: THREE.ShaderMaterial[] = [];
let scanlineMat: THREE.ShaderMaterial | null = null;
let scanlinePass: ShaderPass | null = null;
let vizModeUnsub: (() => void) | null = null;

let time = 0;
let cameraY = 0;          // descending camera Y position
let cameraVelocity = 0;   // current fall speed (smoothed)
let beatKick = 0;         // decaying beat impulse
let lastBeatIndex = -1;

// Shared uniforms (typed for efficiency)
const uTime: THREE.IUniform<number>    = { value: 0 };
const uBands: THREE.IUniform<number[]> = { value: new Array(7).fill(0) };
const uDistortion: THREE.IUniform<number> = { value: 0.5 };
const uBassAcc: THREE.IUniform<number>  = { value: 0 };     // bass/treble accent colour

// ── Vertex shader: horizontal row displacement driven by freq bands ────────────

const VERT = /* glsl */`
  uniform float uTime;
  uniform float uBands[7];
  uniform float uDistortion;
  varying float vY;
  varying float vX;
  varying vec3  vPos;

  // Sample the 7 bands at a normalised [0,1] vertical position
  float bandAt(float t) {
    float fi = t * 6.0;
    int i0 = int(floor(fi));
    int i1 = min(i0 + 1, 6);
    float f  = fract(fi);
    return mix(uBands[i0], uBands[i1], f);
  }

  void main() {
    // position.y is in [-1, 1] (panel height normalised to 1 unit)
    float normY = (position.y + 1.0) * 0.5;   // 0=bottom 1=top
    float amp   = bandAt(normY);

    // Horizontal displacement: sinusoidal ripple along the scan row
    float row   = normY * 32.0;                // quantise into ~32 scan rows
    float wave  = sin(row * 3.14159 * 2.0 + uTime * 2.5) * 0.5 + 0.5;
    float dx    = amp * uDistortion * wave * 0.35;

    // Fine sub-pixel shimmer on treble
    float shim  = uBands[6] * uDistortion * sin(position.y * 80.0 + uTime * 7.0) * 0.05;

    vec3 displaced = vec3(position.x + dx + shim, position.y, position.z);
    vY   = normY;
    vX   = position.x;
    vPos = displaced;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
  }
`;

// ── Fragment shader: near-monochrome scan lines with warm/cool accent ─────────

const FRAG = /* glsl */`
  uniform float uTime;
  uniform float uBands[7];
  uniform float uBassAcc;      // 0=cool treble dominant, 1=warm bass dominant
  varying float vY;
  varying float vX;
  varying vec3  vPos;

  void main() {
    // CRT horizontal scan line pattern (fine stripes at half-pixel density)
    float rowF = fract(gl_FragCoord.y * 0.5);
    float scanMask = rowF < 0.5 ? 0.75 : 1.0;

    // Band amplitude at this vertical position
    float fi = vY * 6.0;
    int i0 = int(floor(fi));
    int i1 = min(i0 + 1, 6);
    float amp = mix(uBands[i0], uBands[i1], fract(fi));

    // Brightness — scan-line data: low-amp = dim, high-amp = bright white
    float brightness = 0.08 + amp * 0.92;

    // Warm/cool accent: bass shifts toward warm amber, treble toward steel-blue
    vec3 warmCol = vec3(1.0, 0.82, 0.55);  // amber
    vec3 coolCol = vec3(0.55, 0.78, 1.0);  // steel-blue
    vec3 whiteCol = vec3(1.0);
    vec3 accentCol = mix(coolCol, warmCol, uBassAcc);
    vec3 col = mix(whiteCol, accentCol, 0.35) * brightness * scanMask;

    // Fade toward panel edges (avoid hard seams between panels)
    float edgeFade = smoothstep(0.0, 0.05, 0.5 - abs(vX));
    col *= max(edgeFade, 0.3);

    // Fine vertical edge line (data column separator)
    float edgeLine = step(0.47, abs(vX));
    col = mix(col, col * 0.1, edgeLine);

    gl_FragColor = vec4(col, 1.0);
  }
`;

// ── CRT vignette + subtle scanline pass ──────────────────────────────────────

const SCANLINE_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0.0 },
  },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse;
    uniform float uTime;
    varying vec2 vUv;

    void main() {
      vec4 color = texture2D(tDiffuse, vUv);
      // Vignette
      vec2 d = vUv - 0.5;
      float vig = 1.0 - dot(d, d) * 2.0;
      vig = clamp(vig, 0.0, 1.0);
      // Very faint grain
      float grain = fract(sin(dot(vUv, vec2(127.1, 311.7)) + uTime * 0.3) * 43758.5453) * 0.04;
      color.rgb = color.rgb * vig + grain;
      gl_FragColor = color;
    }
  `,
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function buildPanels(count: number): void {
  if (panelGroup) {
    panelMeshes.forEach(m => { m.geometry.dispose(); });
    panelMats.forEach(m => m.dispose());
    panelMeshes = [];
    panelMats = [];
    scene?.remove(panelGroup);
  }
  panelGroup = new THREE.Group();

  const radius   = 5.0;
  const height   = isMobile ? 10 : 12;
  const segments = isMobile ? 32 : 64;  // vertical geometry segments

  for (let i = 0; i < count; i++) {
    const theta = (i / count) * Math.PI * 2;
    const geo   = new THREE.PlaneGeometry(
      (2 * Math.PI * radius) / count * 0.92,  // width: gap between panels
      height,
      1,
      segments
    );
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime:       uTime,
        uBands:      uBands,
        uDistortion: uDistortion,
        uBassAcc:    uBassAcc,
      },
      vertexShader:   VERT,
      fragmentShader: FRAG,
      side: THREE.FrontSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(
      Math.sin(theta) * radius,
      0,
      Math.cos(theta) * radius
    );
    mesh.rotation.y = -theta;
    panelGroup.add(mesh);
    panelMeshes.push(mesh);
    panelMats.push(mat);
  }

  // Floor/ceiling tiles to close the tunnel (simple dark plane)
  const diskGeo = new THREE.CircleGeometry(radius, count);
  const diskMat = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const floor  = new THREE.Mesh(diskGeo, diskMat);
  const ceiling = new THREE.Mesh(diskGeo, diskMat);
  floor.rotation.x   = -Math.PI / 2;
  ceiling.rotation.x =  Math.PI / 2;
  floor.position.y   = -height / 2;
  ceiling.position.y =  height / 2;
  panelGroup.add(floor, ceiling);

  scene!.add(panelGroup);
}

// ── Init ──────────────────────────────────────────────────────────────────────

function init(): void {
  if (initialized) return;
  initialized = true;

  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:1;';
  document.body.appendChild(threeCanvas);

  renderer = new THREE.WebGLRenderer({
    canvas:    threeCanvas,
    antialias: !isMobile,
    alpha:     false,
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1 : 1.5));
  renderer.setClearColor(0x000000, 1);
  renderer.toneMapping = THREE.LinearToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene  = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, 0);

  // Build initial panel ring
  const initialCount = isMobile ? 12 : 20;
  buildPanels(initialCount);

  // Post-processing: scanline + vignette
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  scanlineMat  = new THREE.ShaderMaterial(SCANLINE_SHADER);
  scanlinePass = new ShaderPass(scanlineMat);
  composer.addPass(scanlinePass);
  composer.addPass(new OutputPass());

  // Resize handler
  const onResize = (): void => {
    if (!renderer || !camera || !composer) return;
    const w = window.innerWidth, h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    composer.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  // Hide canvas when switching away
  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'datastream' ? 'block' : 'none';
  });
}

// ── Draw ──────────────────────────────────────────────────────────────────────

export function drawDatastream(_p: unknown, dt: number): void {
  if (!initialized) init();
  if (!renderer || !scene || !camera || !composer) return;

  const { state } = store;
  const { amps } = getBandAverages(7);

  // ── Beat detection ─────────────────────────────────────────────────────────
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos      = audioEngine.getPlaybackPosition();
    const adjusted = pos - state.beatOffset;
    const beatIdx  = adjusted >= 0 ? Math.floor(adjusted / state.beatIntervalSec) : -1;
    if (beatIdx > lastBeatIndex) {
      lastBeatIndex = beatIdx;
      beatKick      = 0.6;   // additive velocity kick on beat
    }
  }

  // ── Structural: rebuild panel ring if config changed ──────────────────────
  const targetCount = Math.round(8 + store.config.datastreamPanels * 32); // 8–40
  const currentCount = panelMeshes.length;
  if (Math.abs(targetCount - currentCount) > 1) buildPanels(targetCount);

  // ── Camera descent (CHOP-style: continuous lerp + beat kick) ──────────────
  const descentSpeed = 0.5 + store.config.datastreamDescent * 4.0; // 0.5–4.5 units/s
  const targetVel    = descentSpeed * (dt / 16.667);
  cameraVelocity     = cameraVelocity * 0.92 + targetVel * 0.08 + beatKick * 0.08;
  beatKick          *= 0.88; // decay

  cameraY -= cameraVelocity;

  // Loop the tunnel: when camera has descended one panel-height, snap back
  const panelHeight = isMobile ? 10 : 12;
  if (cameraY < -panelHeight) cameraY += panelHeight;

  camera.position.y = cameraY;

  // Subtle handheld sway
  camera.position.x = Math.sin(time * 0.11) * 0.08;
  camera.position.z = Math.cos(time * 0.07) * 0.08;

  // ── Uniforms ───────────────────────────────────────────────────────────────
  uDistortion.value = store.config.datastreamDistortion;
  uTime.value       = time;
  uBands.value      = [...amps];

  // Bass / treble accent
  const bassSum      = (amps[0] + amps[1]) * 0.5;
  const trebleSum    = (amps[5] + amps[6]) * 0.5;
  const bassAccTarget = bassSum / Math.max(0.01, bassSum + trebleSum);
  uBassAcc.value     = uBassAcc.value * 0.95 + bassAccTarget * 0.05;

  // Scroll the panel group Y fractionally so panels appear to continuously flow past
  if (panelGroup) panelGroup.position.y = cameraY % panelHeight;

  // Scanline pass time
  if (scanlineMat) scanlineMat.uniforms['uTime'].value = time;

  time += dt / 16.667 * 0.016;

  composer.render();
}

// ── Reset ─────────────────────────────────────────────────────────────────────

export function resetDatastream(): void {
  time          = 0;
  cameraY       = 0;
  cameraVelocity = 0;
  beatKick      = 0;
  lastBeatIndex = -1;
  if (camera) {
    camera.position.set(0, 0, 0);
  }
}

// ── Dispose ───────────────────────────────────────────────────────────────────

export function disposeDatastream(): void {
  vizModeUnsub?.();
  vizModeUnsub = null;

  panelMeshes.forEach(m => m.geometry.dispose());
  panelMats.forEach(m => m.dispose());
  panelMeshes = [];
  panelMats   = [];
  panelGroup  = null;

  scanlineMat?.dispose();
  scanlineMat  = null;
  scanlinePass = null;

  composer?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();

  threeCanvas = null;
  renderer    = null;
  scene       = null;
  camera      = null;
  composer    = null;
  initialized = false;
}
