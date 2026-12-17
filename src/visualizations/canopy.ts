/**
 * Canopy — audio-reactive stone ceiling viewed from below
 *
 * A large horizontal mesh hangs overhead; the camera orbits beneath it at
 * human height looking upward. Seven sinusoidal displacement waves (one per
 * frequency band) ripple through the surface; a single warm directional key
 * light rakes across the facets, turning audio dynamics into deep shadows and
 * bright crests on a bare stone-grey surface. No bloom, no rainbow palette,
 * no radial symmetry — drama comes from geometry and raking light alone.
 *
 * The Curl slider (structural) pulls the edges of the ceiling downward,
 * morphing a flat plane into an enclosed cavern vault. Chop scales wave
 * amplitude. Shadow shifts the key light from near-horizontal (0 = maximum
 * shadow drama) to more frontal (1 = even lit, less contrast).
 *
 * Fragment normals are computed via dFdx/dFdy screen-space derivatives,
 * giving each displaced polygon a crisp flat-shaded faceted look.
 *
 * Inspired by Tomás Saraceno "On Air" / "In Orbit" (Palais de Tokyo, Paris
 * 2018 / Kunstsammlung NRW 2013, https://tomassaraceno.com/projects/on-air/)
 * and the TouchDesigner community's real-time Displacement SOP workflows for
 * audio-reactive architectural surfaces.
 *
 * Sliders
 *   Curl   — structural: 0=flat ceiling, 1=cavern vault (edges droop down)
 *   Chop   — wave amplitude sensitivity (0=still stone, 1=heavily rippling)
 *   Shadow — key-light elevation: 0=raking horizontal (deep shadows), 1=flatter
 */

import * as THREE from 'three';
import { store }            from '../state/store';
import { getBandAverages, fovForAspect } from './helpers';
import { audioEngine }      from '../audio/engine';
import { isMobile }         from '../utils/constants';

// ── Module state ──────────────────────────────────────────────────────────────

let initialized  = false;
let threeCanvas  : HTMLCanvasElement        | null = null;
let renderer     : THREE.WebGLRenderer     | null = null;
let scene        : THREE.Scene             | null = null;
let camera       : THREE.PerspectiveCamera | null = null;
let ceilingMesh  : THREE.Mesh              | null = null;
let ceilingMat   : THREE.ShaderMaterial    | null = null;
let ceilingGeo   : THREE.PlaneGeometry     | null = null;
let vizModeUnsub : (() => void)            | null = null;

let time        = 0;
let camAngle    = 0;
let beatKick    = 0;
let lastBeatIdx = -1;

// ── Uniforms ──────────────────────────────────────────────────────────────────

const uTime:     THREE.IUniform<number>   = { value: 0 };
const uAmps:     THREE.IUniform<number[]> = { value: new Array(7).fill(0) };
const uBeatKick: THREE.IUniform<number>   = { value: 0 };
const uCurl:     THREE.IUniform<number>   = { value: 0.3 };
const uChop:     THREE.IUniform<number>   = { value: 0.5 };
const uShadow:   THREE.IUniform<number>   = { value: 0.3 };

// ── GLSL ──────────────────────────────────────────────────────────────────────

// 7 wave propagation directions, evenly distributed in the XZ plane.
// Written as component functions for GLSL 1.00 compatibility (no array constructors).
const WAVE_DIR_GLSL = /* glsl */`
float wdx(int k) {
  if (k == 0) return  1.000;
  if (k == 1) return  0.623;
  if (k == 2) return -0.223;
  if (k == 3) return -0.901;
  if (k == 4) return -0.901;
  if (k == 5) return -0.223;
  return               0.623;
}
float wdz(int k) {
  if (k == 0) return  0.000;
  if (k == 1) return  0.782;
  if (k == 2) return  0.975;
  if (k == 3) return  0.434;
  if (k == 4) return -0.434;
  if (k == 5) return -0.975;
  return               -0.782;
}
`;

const VERT_SHADER = /* glsl */`
  uniform float uTime;
  uniform float uAmps[7];
  uniform float uChop;
  uniform float uCurl;
  uniform float uBeatKick;

  varying vec3 vWorldPos;

  ${WAVE_DIR_GLSL}

  void main() {
    float px = position.x;
    float pz = position.z;
    float r2 = px * px + pz * pz;
    float r  = sqrt(r2);

    float h = 0.0;

    // 7 sinusoidal waves, one per frequency band, travelling across the ceiling
    for (int k = 0; k < 7; k++) {
      float freq  = 0.12 + 0.055 * float(k);
      float speed = 0.45 + 0.14  * float(k);
      float dx    = wdx(k);
      float dz    = wdz(k);
      float arg   = (px * dx + pz * dz) * freq - uTime * speed;
      h += uAmps[k] * uChop * 3.5 * sin(arg);
    }

    // Beat kick: decaying radial Gaussian heave (stone shudder)
    float beatBump = uBeatKick * exp(-r2 * 0.0025) * 2.5;
    h += beatBump;

    // Structural curl: outer rim droops down toward the camera,
    // turning the flat ceiling into a cavern vault at high values.
    // Radius normalised for the 60-unit half-extent of the plane.
    float normR = r / 32.0;
    h -= uCurl * normR * normR * 14.0;

    vec3 displaced = position;
    displaced.y    = h;  // modelMatrix adds ceiling height offset

    vec4 worldPos = modelMatrix * vec4(displaced, 1.0);
    vWorldPos     = worldPos.xyz;
    gl_Position   = projectionMatrix * viewMatrix * worldPos;
  }
`;

const FRAG_SHADER = /* glsl */`
  uniform float uShadow;
  uniform float uBeatKick;
  uniform float uAmps[7];

  varying vec3 vWorldPos;

  void main() {
    // ── Geometric normal from screen-space derivatives ──────────────────────
    // dFdx/dFdy give the rate of change of world position across adjacent
    // fragments, whose cross-product is the polygon normal — no vertex normals
    // needed.  Result is flat-shaded / faceted by construction.
    vec3 dpdx = dFdx(vWorldPos);
    vec3 dpdy = dFdy(vWorldPos);
    vec3 N = normalize(cross(dpdx, dpdy));

    // Camera is below the ceiling; ensure normal faces downward (toward camera).
    if (N.y > 0.0) N = -N;

    // ── Key-light direction ──────────────────────────────────────────────────
    // Shadow=0 → near-horizontal raking (maximum shadow depth)
    // Shadow=1 → more from below the ceiling plane (flatter, less dramatic)
    float elev = mix(0.08, 0.60, uShadow);
    vec3  keyDir  = normalize(vec3(0.90, -elev, 0.44));  // warm side key
    vec3  fillDir = normalize(vec3(-0.70, -0.20, -0.60)); // cool fill opposite

    // ── Material ─────────────────────────────────────────────────────────────
    vec3 stoneBase  = vec3(0.30, 0.26, 0.22);  // warm grey limestone

    // Subtle total amplitude brightening (surface warms slightly when loud)
    float totalAmp = 0.0;
    for (int k = 0; k < 7; k++) totalAmp += uAmps[k];
    totalAmp /= 7.0;
    vec3 stoneColor = stoneBase + vec3(0.04, 0.03, 0.01) * totalAmp;

    // ── Phong diffuse ────────────────────────────────────────────────────────
    float dKey  = max(dot(N, keyDir),  0.0);
    float dFill = max(dot(N, fillDir), 0.0);

    vec3 warmAmber = vec3(0.95, 0.80, 0.55);  // warm tungsten key
    vec3 coolBlue  = vec3(0.45, 0.60, 0.80);  // cool steel fill

    vec3 ambient = stoneColor * 0.07;
    vec3 diffuse = stoneColor * (warmAmber * dKey * 0.88 + coolBlue * dFill * 0.22);

    // ── Blinn-Phong specular ─────────────────────────────────────────────────
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 H = normalize(keyDir + V);
    float spec = pow(max(dot(N, H), 0.0), 64.0) * 0.35;
    vec3 specular = warmAmber * spec;

    // ── Beat flash: brief warm surge ─────────────────────────────────────────
    vec3 color = ambient + diffuse + specular;
    color += vec3(0.18, 0.12, 0.05) * uBeatKick * 0.4;

    gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
  }
`;

// ── Setup ─────────────────────────────────────────────────────────────────────

function setup(): void {
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  const w = window.innerWidth;
  const h = window.innerHeight;

  renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: !isMobile });
  renderer.setSize(w, h);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isMobile ? 1.0 : 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  // Deep charcoal background — the void above/around the ceiling
  scene.background = new THREE.Color(0x060504);

  const aspect = w / h;
  camera = new THREE.PerspectiveCamera(fovForAspect(72, aspect), aspect, 0.1, 200);

  // Ceiling plane: large and high-resolution so waves are smooth.
  // Fewer segments on mobile to keep frame budget.
  const segs = isMobile ? 48 : 100;
  ceilingGeo = new THREE.PlaneGeometry(80, 80, segs, segs);
  ceilingGeo.rotateX(-Math.PI / 2);  // flat in XZ, normals pointing +Y

  ceilingMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime:     uTime,
      uAmps:     uAmps,
      uBeatKick: uBeatKick,
      uCurl:     uCurl,
      uChop:     uChop,
      uShadow:   uShadow,
    },
    vertexShader:   VERT_SHADER,
    fragmentShader: FRAG_SHADER,
    side: THREE.BackSide,  // camera looks up at the bottom face
  });

  ceilingMesh = new THREE.Mesh(ceilingGeo, ceilingMat);
  ceilingMesh.position.y = 6;  // ceiling height above camera
  scene.add(ceilingMesh);

  // Hide canvas when switching away
  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (threeCanvas) threeCanvas.style.display = data === 'canopy' ? 'block' : 'none';
  });

  initialized = true;
}

// ── Draw ──────────────────────────────────────────────────────────────────────

export function drawCanopy(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !camera) return;

  const { amps, transients } = getBandAverages(7);

  // Beat detection (CHOP-style: impulse on beat, continuous exponential decay)
  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos  = audioEngine.getPlaybackPosition();
    const adj  = pos - state.beatOffset;
    const bidx = adj >= 0 ? Math.floor(adj / state.beatIntervalSec) : -1;
    if (bidx > lastBeatIdx) {
      lastBeatIdx = bidx;
      beatKick    = 1.0;
    }
  }
  // Also kick on strong transients (mic mode / no BPM)
  const maxTransient = Math.max(...transients);
  if (maxTransient > 1.8 && beatKick < 0.4) beatKick = 0.6;

  beatKick *= Math.pow(0.82, dt);  // exponential decay ~0.6s half-life

  time += dt * 0.016;

  // Update uniforms from config
  const cfg = store.config;
  uCurl.value     = cfg.canopyCurl;
  uChop.value     = cfg.canopyChop;
  uShadow.value   = cfg.canopyShadow;
  uBeatKick.value = beatKick;
  uTime.value     = time;
  for (let k = 0; k < 7; k++) uAmps.value[k] = amps[k];

  // Camera orbits beneath the ceiling at human height.
  // Slight amplitude-driven speed variation adds feel of the space breathing.
  const totalAmp = amps.reduce((s, a) => s + a, 0) / 7;
  camAngle += dt * (0.003 + 0.002 * totalAmp);

  const camR = 16;
  // Gentle vertical sway so the camera doesn't orbit at exactly fixed height
  const camH = 0.5 + 1.0 * Math.sin(camAngle * 0.27);

  camera.position.set(camR * Math.cos(camAngle), camH, camR * Math.sin(camAngle));
  camera.lookAt(0, 5.5, 0);  // look slightly toward ceiling centre

  // Handle window resize
  const cw = window.innerWidth;
  const ch = window.innerHeight;
  if (renderer.domElement.width !== cw || renderer.domElement.height !== ch) {
    renderer.setSize(cw, ch);
    camera.aspect = cw / ch;
    camera.updateProjectionMatrix();
  }

  renderer.render(scene, camera);
}

// ── Reset ─────────────────────────────────────────────────────────────────────

export function resetCanopy(): void {
  time        = 0;
  camAngle    = 0;
  beatKick    = 0;
  lastBeatIdx = -1;
  for (let k = 0; k < 7; k++) uAmps.value[k] = 0;
  uBeatKick.value = 0;
  uTime.value     = 0;
}

// ── Dispose ───────────────────────────────────────────────────────────────────

export function disposeCanopy(): void {
  vizModeUnsub?.();
  vizModeUnsub = null;

  ceilingGeo?.dispose();
  ceilingGeo  = null;

  ceilingMat?.dispose();
  ceilingMat  = null;

  ceilingMesh = null;

  renderer?.dispose();
  renderer = null;

  if (threeCanvas?.parentNode) {
    threeCanvas.parentNode.removeChild(threeCanvas);
  }
  threeCanvas = null;

  scene  = null;
  camera = null;

  time        = 0;
  camAngle    = 0;
  beatKick    = 0;
  lastBeatIdx = -1;
  initialized = false;
}
