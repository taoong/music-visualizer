/**
 * Veldt — 3D audio-reactive grass field
 * Dense field of swaying grass blades; 7 frequency bands drive sway amplitude
 * in horizontal zones (sub-bass=left → brilliance=right); warm directional
 * raking light at low angle creates dramatic depth; atmospheric in-shader fog;
 * camera orbits at eye level for an immersive ground-level perspective;
 * beat flash briefly brightens blade tips; custom ShaderMaterial vertex shader
 * drives quadratic sway falloff (roots planted, tips free); no bloom — drama
 * from geometry and raking light alone; inspired by teamLab "Moss Garden of
 * Resonating Microcosms — Solidified Light Color, White" (2019,
 * https://www.teamlab.art/w/mossgardenresonating-solidifiedlightcolor/) and
 * Marshmallow Laser Feast "In The Eyes of the Animal" (2015, Grizedale Forest);
 * sliders: Scale (blade height 0=short lawn→1=tall reeds — structural),
 * Sway (wind/audio sway amplitude), Palette (warm golden sunset→cool moonlit
 * silver); keyboard: F89
 */
import * as THREE from 'three';
import { store } from '../state/store';
import { getBandAverages } from './helpers';
import { audioEngine } from '../audio/engine';
import { isMobile } from '../utils/constants';

// ── Module state ──────────────────────────────────────────────────────────────

let initialized    = false;
let threeCanvas:  HTMLCanvasElement | null       = null;
let renderer:     THREE.WebGLRenderer | null     = null;
let scene:        THREE.Scene | null             = null;
let camera:       THREE.PerspectiveCamera | null = null;
let grassMesh:    THREE.Mesh | null              = null;
let grassMat:     THREE.ShaderMaterial | null    = null;
let groundMesh:   THREE.Mesh | null              = null;
let groundMat:    THREE.MeshBasicMaterial | null = null;
let vizModeUnsub: (() => void) | null            = null;

let time       = 0;
let camTheta   = 0;
let lastBeatIdx = -1;
let beatFlash  = 0;

// ── Uniforms ──────────────────────────────────────────────────────────────────

const uTime:      THREE.IUniform<number>       = { value: 0 };
const uBands:     THREE.IUniform<number[]>      = { value: new Array(7).fill(0) };
const uScale:     THREE.IUniform<number>       = { value: 1.0 };
const uSway:      THREE.IUniform<number>       = { value: 0.5 };
const uPalette:   THREE.IUniform<number>       = { value: 0.0 };
const uBeatFlash: THREE.IUniform<number>       = { value: 0.0 };
const uCamPos:    THREE.IUniform<THREE.Vector3> = { value: new THREE.Vector3() };

// ── Constants ─────────────────────────────────────────────────────────────────

const BLADE_COUNT = isMobile ? 1500 : 5000;
const FIELD_HALF  = 18;  // field extends ±18 units in XZ
const BASE_H      = 2.4; // base blade height (multiplied by uScale in shader)

const CLEAR_WARM = new THREE.Color(0x1a0d03);
const CLEAR_COOL = new THREE.Color(0x060810);
const clearBuf   = new THREE.Color();

// ── Vertex shader ─────────────────────────────────────────────────────────────

const VERT = /* glsl */`
  attribute float aT;
  attribute vec2  aXZBase;
  attribute float aBandT;
  attribute vec3  aFaceNormal;

  uniform float uTime;
  uniform float uBands[7];
  uniform float uScale;
  uniform float uSway;

  varying float vT;
  varying float vBandAmp;
  varying vec3  vFaceN;
  varying vec3  vWorldPos;

  float sampleBands(float t) {
    float fi = clamp(t, 0.0, 6.0);
    int   i0 = int(floor(fi));
    int   i1 = min(i0 + 1, 6);
    return mix(uBands[i0], uBands[i1], fract(fi));
  }

  void main() {
    float bandAmp = sampleBands(aBandT);

    // Quadratic: roots planted, tips swing fully
    float swayT = aT * aT;

    // Layered wind oscillation (organic feel)
    float wp   = aXZBase.x * 0.11 + aXZBase.y * 0.07 + uTime * 1.7;
    float wind = sin(wp) * 0.22 + sin(wp * 1.6 + 1.1) * 0.08;

    // Per-blade sway direction varies continuously across the field
    float swaySign = sin(aXZBase.x * 0.5 + aXZBase.y * 0.4);
    float audio    = bandAmp * uSway * 1.6 * swaySign;

    float swayX = (wind + audio) * swayT;

    // Height: position.y carries pre-baked variation, shader scales it
    float worldY = position.y * uScale;
    float worldX = position.x + swayX;

    vec3 p = vec3(worldX, worldY, position.z);
    vWorldPos = p;
    vT        = aT;
    vBandAmp  = bandAmp;
    vFaceN    = aFaceNormal;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

// ── Fragment shader ───────────────────────────────────────────────────────────

const FRAG = /* glsl */`
  uniform float uPalette;
  uniform float uBeatFlash;
  uniform vec3  uCamPos;

  varying float vT;
  varying float vBandAmp;
  varying vec3  vFaceN;
  varying vec3  vWorldPos;

  void main() {
    // Face normal, flipped for back faces
    vec3 N = normalize(vFaceN);
    if (!gl_FrontFacing) N = -N;

    // Fixed warm-angled raking light (low, from the side)
    vec3 L    = normalize(vec3(0.55, 0.60, 0.35));
    float diff     = max(dot(N, L),  0.0);
    // Back-scatter: translucent grass lit from behind
    float backDiff = max(dot(-N, L), 0.0) * 0.30;

    // Palette: 0=warm golden sunset, 1=cool moonlit silver
    vec3 rootWarm = vec3(0.07, 0.04, 0.01);
    vec3 tipWarm  = vec3(0.82, 0.64, 0.17);
    vec3 rootCool = vec3(0.03, 0.06, 0.09);
    vec3 tipCool  = vec3(0.52, 0.65, 0.78);

    vec3 rootC = mix(rootWarm, rootCool, uPalette);
    vec3 tipC  = mix(tipWarm,  tipCool,  uPalette);

    // Colour: dark at root → bright at tip, boosted by audio amplitude
    vec3 baseC = mix(rootC, tipC, vT * vT);
    baseC += tipC * vBandAmp * 0.28 * vT;

    // Phong + beat flash at tips
    vec3 color = baseC * (0.22 + diff * 0.72 + backDiff);
    color += tipC * uBeatFlash * vT * 0.35;

    // In-shader atmospheric fog matching warm/cool clear colour
    vec3 fogWarm = vec3(0.100, 0.051, 0.012);
    vec3 fogCool = vec3(0.024, 0.031, 0.059);
    vec3 fogC    = mix(fogWarm, fogCool, uPalette);
    float dist   = length(uCamPos - vWorldPos);
    float fogF   = exp(-dist * dist * 0.0038);
    color = mix(fogC, color, fogF);

    gl_FragColor = vec4(color, 1.0);
  }
`;

// ── Geometry builder ──────────────────────────────────────────────────────────

function buildGrassGeometry(): THREE.BufferGeometry {
  const VC = 4; // vertices per blade (tapered quad)

  const positions   = new Float32Array(BLADE_COUNT * VC * 3);
  const aT          = new Float32Array(BLADE_COUNT * VC);
  const aXZBase     = new Float32Array(BLADE_COUNT * VC * 2);
  const aBandT      = new Float32Array(BLADE_COUNT * VC);
  const aFaceNormal = new Float32Array(BLADE_COUNT * VC * 3);
  const indices: number[] = [];

  for (let i = 0; i < BLADE_COUNT; i++) {
    const cx = (Math.random() - 0.5) * 2 * FIELD_HALF;
    const cz = (Math.random() - 0.5) * 2 * FIELD_HALF;

    // Random blade orientation in XZ
    const angle = Math.random() * Math.PI * 2;
    const cosA  = Math.cos(angle);
    const sinA  = Math.sin(angle);

    // Half-width at base; tapers to 15% at tip
    const hw = 0.025 + Math.random() * 0.02;
    // Height variation per blade (applied in JS; shader scales by uScale)
    const h  = BASE_H * (0.5 + Math.random() * 0.9);

    // Band index from X position (0=sub-bass left, 6=brilliance right)
    const bandT = ((cx / FIELD_HALF + 1.0) * 0.5) * 6.0;

    // Face normal: perpendicular to blade edge direction in XZ, unit length
    const nX = -sinA;
    const nZ =  cosA;

    const v = i * VC;

    // Bottom-left  (aT=0)
    positions[v*3]     = cx - hw * cosA;
    positions[v*3 + 1] = 0;
    positions[v*3 + 2] = cz - hw * sinA;

    // Bottom-right (aT=0)
    positions[(v+1)*3]     = cx + hw * cosA;
    positions[(v+1)*3 + 1] = 0;
    positions[(v+1)*3 + 2] = cz + hw * sinA;

    // Top-right, tapered (aT=1)
    positions[(v+2)*3]     = cx + hw * 0.15 * cosA;
    positions[(v+2)*3 + 1] = h;
    positions[(v+2)*3 + 2] = cz + hw * 0.15 * sinA;

    // Top-left, tapered (aT=1)
    positions[(v+3)*3]     = cx - hw * 0.15 * cosA;
    positions[(v+3)*3 + 1] = h;
    positions[(v+3)*3 + 2] = cz - hw * 0.15 * sinA;

    // aT: root=0, tip=1
    aT[v] = 0; aT[v+1] = 0; aT[v+2] = 1; aT[v+3] = 1;

    for (let k = 0; k < 4; k++) {
      aXZBase[(v+k)*2]     = cx;
      aXZBase[(v+k)*2 + 1] = cz;
      aBandT[v+k]          = bandT;
      aFaceNormal[(v+k)*3]     = nX;
      aFaceNormal[(v+k)*3 + 1] = 0;
      aFaceNormal[(v+k)*3 + 2] = nZ;
    }

    // Two triangles per blade
    indices.push(v, v+1, v+2,  v, v+2, v+3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position',    new THREE.BufferAttribute(positions,   3));
  geo.setAttribute('aT',          new THREE.BufferAttribute(aT,          1));
  geo.setAttribute('aXZBase',     new THREE.BufferAttribute(aXZBase,     2));
  geo.setAttribute('aBandT',      new THREE.BufferAttribute(aBandT,      1));
  geo.setAttribute('aFaceNormal', new THREE.BufferAttribute(aFaceNormal, 3));
  geo.setIndex(indices);

  return geo;
}

// ── Setup ─────────────────────────────────────────────────────────────────────

function setup(): void {
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  renderer = new THREE.WebGLRenderer({
    canvas:    threeCanvas,
    antialias: !isMobile,
    alpha:     false,
  });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.0 : 2.0));
  renderer.setClearColor(CLEAR_WARM, 1);

  scene  = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(
    58,
    window.innerWidth / window.innerHeight,
    0.05, 120
  );
  camera.position.set(0, 1.5, 12);
  camera.lookAt(0, 0.6, 0);

  // Grass blades
  const geo = buildGrassGeometry();
  grassMat  = new THREE.ShaderMaterial({
    vertexShader:   VERT,
    fragmentShader: FRAG,
    uniforms: {
      uTime:      uTime,
      uBands:     uBands,
      uScale:     uScale,
      uSway:      uSway,
      uPalette:   uPalette,
      uBeatFlash: uBeatFlash,
      uCamPos:    uCamPos,
    },
    side: THREE.DoubleSide,
  });
  grassMesh = new THREE.Mesh(geo, grassMat);
  scene.add(grassMesh);

  // Dark ground plane (blades root from it)
  const gGeo = new THREE.PlaneGeometry(FIELD_HALF * 2.5, FIELD_HALF * 2.5);
  groundMat  = new THREE.MeshBasicMaterial({ color: 0x0a0603 });
  groundMesh = new THREE.Mesh(gGeo, groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.position.y = -0.002;
  scene.add(groundMesh);

  // Listen for viz mode changes to show/hide canvas
  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'veldt' ? 'block' : 'none';
  });

  initialized = true;
}

// ── Draw ──────────────────────────────────────────────────────────────────────

export function drawVeldt(_p: unknown, dt: number): void {
  if (!initialized) setup();

  time += dt * 0.016;

  const { amps } = getBandAverages(7);

  // Update uniforms
  uBands.value    = amps.slice();
  uTime.value     = time;
  uScale.value    = 0.4 + store.config.veldScale * 1.5;  // 0.4→1.9 height mult
  uSway.value     = 0.08 + store.config.veldSway * 1.3;  // sway amplitude
  uPalette.value  = store.config.veldPalette;

  // Beat detection
  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos = audioEngine.getPlaybackPosition();
    const adj = pos - state.beatOffset;
    const idx = adj >= 0 ? Math.floor(adj / state.beatIntervalSec) : -1;
    if (idx > lastBeatIdx) {
      lastBeatIdx = idx;
      beatFlash   = 1.0;
    }
  }
  beatFlash        *= Math.pow(0.86, dt);
  uBeatFlash.value  = beatFlash;

  // Camera: low orbit at eye level, slow continuous drift
  const orbitSpeed = 0.00045 + store.config.veldSway * 0.00045;
  camTheta += dt * orbitSpeed;
  const orbitR = 11.5 + amps[1] * 2.5; // bass gently shifts orbit radius
  if (camera) {
    camera.position.x = Math.sin(camTheta) * orbitR;
    camera.position.z = Math.cos(camTheta) * orbitR;
    camera.position.y = 1.1 + amps[1] * 0.4 + beatFlash * 0.18;
    camera.lookAt(0, 0.65, 0);
    uCamPos.value.copy(camera.position);
  }

  // Update clear colour from palette slider
  clearBuf.lerpColors(CLEAR_WARM, CLEAR_COOL, store.config.veldPalette);
  renderer!.setClearColor(clearBuf, 1);

  renderer!.render(scene!, camera!);
}

// ── Reset (resize) ────────────────────────────────────────────────────────────

export function resetVeldt(): void {
  if (!initialized) return;
  const w = window.innerWidth, h = window.innerHeight;
  renderer?.setSize(w, h);
  if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
}

// ── Dispose ───────────────────────────────────────────────────────────────────

export function disposeVeldt(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;
  grassMesh?.geometry.dispose();
  grassMat?.dispose();
  groundMesh?.geometry.dispose();
  groundMat?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();
  threeCanvas = null; renderer = null; scene = null; camera = null;
  grassMesh   = null; grassMat  = null;
  groundMesh  = null; groundMat = null;
  time = 0; camTheta = 0; lastBeatIdx = -1; beatFlash = 0;
  initialized = false;
}
