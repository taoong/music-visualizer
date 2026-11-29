/**
 * Corona — Three.js WebGL overlay visualization
 * Solar plasma arc loops orbit a central star sphere; inspired by NASA Solar
 * Dynamics Observatory footage of coronal prominence loops (SDO/AIA imagery).
 * 7 frequency bands each drive a set of arc loops that rise from and fall back
 * to the stellar surface, powered by audio amplitude. Restrained near-monochrome
 * amber-to-white palette. No radial symmetry, no rainbow band mapping.
 *
 * Inspiration: NASA SDO "Ten Years of the Sun" time-lapse (2020)
 * https://www.nasa.gov/feature/goddard/2020/ten-years-of-the-sun
 * and Refik Anadol "Sense of Space" data-sculpture aesthetics.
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

// ── Constants ─────────────────────────────────────────────────────────────────

const SPHERE_RADIUS = 1.5;
const MAX_ARCS_PER_BAND = isMobile ? 3 : 6;
const POINTS_PER_ARC   = isMobile ? 32 : 56;
const TOTAL_ARCS       = 7 * MAX_ARCS_PER_BAND;
const TOTAL_PTS        = TOTAL_ARCS * POINTS_PER_ARC;

// ── Module state ──────────────────────────────────────────────────────────────

let initialized    = false;
let threeCanvas    : HTMLCanvasElement | null = null;
let renderer       : THREE.WebGLRenderer | null = null;
let scene          : THREE.Scene | null = null;
let camera         : THREE.PerspectiveCamera | null = null;
let composer       : EffectComposer | null = null;
let arcPoints      : THREE.Points | null = null;
let arcMat         : THREE.ShaderMaterial | null = null;
let arcGeo         : THREE.BufferGeometry | null = null;
let starMesh       : THREE.Mesh | null = null;
let starMat        : THREE.ShaderMaterial | null = null;
let vizModeUnsub   : (() => void) | null = null;
let resizeObs      : ResizeObserver | null = null;

// Camera state
let camTheta  = 0;         // azimuth angle
let camElev   = 0.42;      // elevation (radians)
let camDist   = 9.0;       // current camera distance
let camSpeed  = 0.0;       // extra angular velocity (decays)

// Audio smoothing
let smoothBands   = new Float32Array(7);
let beatKick      = 0;     // decaying beat flash [0..1]
let lastBeatIdx   = -1;
let bandPhases    = new Float32Array(7); // slow per-band rotation around Y

// Uniforms (arc material)
const uTime         : THREE.IUniform<number>   = { value: 0 };
const uBands        : THREE.IUniform<number[]> = { value: new Array(7).fill(0) };
const uArcsPerBand  : THREE.IUniform<number>   = { value: MAX_ARCS_PER_BAND };
const uMaxHeight    : THREE.IUniform<number>   = { value: 4.0 };
const uBeatFlash    : THREE.IUniform<number>   = { value: 0 };
const uWarmth       : THREE.IUniform<number>   = { value: 0.5 };
const uPhaseOffset  : THREE.IUniform<number[]> = { value: new Array(7).fill(0) };
const uSphereR      : THREE.IUniform<number>   = { value: SPHERE_RADIUS };

// Uniforms (star material)
const sUTime  : THREE.IUniform<number>   = { value: 0 };
const sBands  : THREE.IUniform<number[]> = { value: new Array(7).fill(0) };
const sWarmth : THREE.IUniform<number>   = { value: 0.5 };

// ── GLSL: arc vertex shader ───────────────────────────────────────────────────

const ARC_VERT = /* glsl */`
  attribute vec3  aFootA;
  attribute vec3  aFootB;
  attribute vec3  aApexDir;
  attribute float aT;
  attribute float aBandId;
  attribute float aArcIdx;

  uniform float uBands[7];
  uniform float uMaxHeight;
  uniform float uArcsPerBand;
  uniform float uPhaseOffset[7];
  uniform float uBeatFlash;
  uniform float uSphereR;

  varying float vBandId;
  varying float vBandAmp;
  varying float vT;
  varying float vActive;

  // Rotate a vector around the Y axis
  vec3 rotY(vec3 v, float a) {
    float c = cos(a);
    float s = sin(a);
    return vec3(c * v.x + s * v.z, v.y, -s * v.x + c * v.z);
  }

  void main() {
    int bandInt = int(aBandId);
    float amp   = uBands[bandInt];

    vActive  = aArcIdx < uArcsPerBand ? 1.0 : 0.0;
    vBandId  = aBandId;
    vBandAmp = amp;
    vT       = aT;

    float phase = uPhaseOffset[bandInt];
    vec3 footA   = rotY(aFootA,   phase);
    vec3 footB   = rotY(aFootB,   phase);
    vec3 apexDir = rotY(aApexDir, phase);

    // Quadratic Bezier control points
    float height = amp * uMaxHeight + 0.08; // small minimum so feet show
    vec3 P0 = footA   * uSphereR;
    vec3 P2 = footB   * uSphereR;
    vec3 P1 = apexDir * (uSphereR + height);

    float u   = 1.0 - aT;
    vec3  pos = u * u * P0 + 2.0 * u * aT * P1 + aT * aT * P2;

    vec4 viewPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position  = projectionMatrix * viewPos;

    // Perspective point size (larger near camera)
    float dist     = max(-viewPos.z, 0.1);
    float baseSize = mix(1.5, 5.5, amp) * (1.0 + uBeatFlash * 0.8);
    gl_PointSize   = vActive * baseSize * 350.0 / dist;
  }
`;

// ── GLSL: arc fragment shader ─────────────────────────────────────────────────

const ARC_FRAG = /* glsl */`
  uniform float uWarmth;

  varying float vBandId;
  varying float vBandAmp;
  varying float vT;
  varying float vActive;

  void main() {
    if (vActive < 0.5) discard;

    // Soft circle shape
    vec2  uv = gl_PointCoord - 0.5;
    float d  = length(uv);
    if (d > 0.5) discard;

    // Fade at arc endpoints and particle edge
    float endFade  = smoothstep(0.0, 0.08, vT) * smoothstep(0.0, 0.08, 1.0 - vT);
    float edgeFade = 1.0 - clamp(d * 2.0, 0.0, 1.0);
    float alpha    = edgeFade * endFade * max(vBandAmp * 1.4, 0.15);

    // Palette: low bands (sub/bass) = deeper amber, high bands = white-blue
    // uWarmth=0 → blue-white corona, uWarmth=1 → warm amber-gold
    float bandFrac = vBandId / 6.0;

    // Core colors
    vec3 warmAmber  = vec3(1.00, 0.70, 0.12); // amber-gold
    vec3 coolBlue   = vec3(0.70, 0.88, 1.00); // pale blue-white
    vec3 hotWhite   = vec3(1.00, 0.97, 0.90); // near-white hot core

    // Blend between warm and cool based on band and warmth slider
    float coolBias = bandFrac * (1.0 - uWarmth); // high bands pull cool when warmth is low
    vec3  baseCol  = mix(warmAmber, coolBlue, coolBias);

    // Core glow: brighter towards particle center
    float coreFrac = smoothstep(0.5, 0.0, d);
    vec3  col      = mix(baseCol, hotWhite, coreFrac * 0.6);

    gl_FragColor = vec4(col, alpha);
  }
`;

// ── GLSL: star vertex shader ──────────────────────────────────────────────────

const STAR_VERT = /* glsl */`
  uniform float uTime;
  uniform float uBands[7];

  varying vec3  vNorm;
  varying float vHot;

  void main() {
    vec3 n = normalize(position);

    // Granulation-like surface displacement driven by bass
    float d = 0.0;
    d += uBands[0] * 0.09 * sin(n.x * 8.0  + uTime * 1.9);
    d += uBands[1] * 0.07 * sin(n.y * 11.0 + uTime * 2.8);
    d += uBands[2] * 0.05 * sin(n.z * 15.0 + uTime * 4.1);
    d += uBands[6] * 0.03 * sin((n.x + n.y) * 22.0 + uTime * 6.5);
    d += 0.012 * sin(n.x * 5.0 + uTime * 0.7) * sin(n.z * 7.0 + uTime * 1.1);

    vec3 newPos = position + n * d;
    vNorm = normalize(normalMatrix * n);

    // Surface "hotspot" value for coloring
    vHot  = 0.5 + 0.5 * sin(n.x * 4.0 + n.y * 3.0 + uTime * 1.5);

    gl_Position = projectionMatrix * modelViewMatrix * vec4(newPos, 1.0);
  }
`;

// ── GLSL: star fragment shader ────────────────────────────────────────────────

const STAR_FRAG = /* glsl */`
  uniform float uBands[7];
  uniform float sWarmth;

  varying vec3  vNorm;
  varying float vHot;

  void main() {
    // Base star colors — always warm, just shift cooler with sWarmth=0
    vec3 hotCore  = vec3(1.00, 0.95, 0.70);
    vec3 midGlow  = vec3(1.00, 0.55, 0.05);
    vec3 darkSpot = vec3(0.55, 0.12, 0.00);

    // Granulation pattern
    float brightness = 0.3 + 0.7 * vHot + uBands[0] * 0.3 + uBands[1] * 0.2;
    vec3 col = mix(darkSpot, mix(midGlow, hotCore, vHot), brightness);

    // Cool shift: warmth=0 adds a bluish tint to represent a hotter, whiter star
    col = mix(col * vec3(0.7, 0.8, 1.0), col, sWarmth);

    // Rim darkening (limb darkening like a real star)
    float limb = abs(dot(normalize(vNorm), vec3(0.0, 0.0, 1.0)));
    col *= mix(0.55, 1.0, limb);

    gl_FragColor = vec4(col, 1.0);
  }
`;

// ── Arc geometry builder ──────────────────────────────────────────────────────

function buildArcGeometry(): THREE.BufferGeometry {
  const aFootA    = new Float32Array(TOTAL_PTS * 3);
  const aFootB    = new Float32Array(TOTAL_PTS * 3);
  const aApexDir  = new Float32Array(TOTAL_PTS * 3);
  const aT        = new Float32Array(TOTAL_PTS);
  const aBandId   = new Float32Array(TOTAL_PTS);
  const aArcIdx   = new Float32Array(TOTAL_PTS);

  // Pre-generate arc data once at setup
  // We tile each arc's static footA/footB/apexDir across all its points
  let ptIdx = 0;

  // Arc distribution: each band gets MAX_ARCS_PER_BAND arcs spread around
  // the sphere at that band's longitude range, with varying latitudes
  const rng = mulberry32(0xdeadbeef); // deterministic RNG

  for (let b = 0; b < 7; b++) {
    for (let a = 0; a < MAX_ARCS_PER_BAND; a++) {
      // Longitude of arc midpoint (evenly spread per band, plus small random offset)
      const midLon = (b / 7) * Math.PI * 2 + (a / MAX_ARCS_PER_BAND) * Math.PI * 2 / 7
                     + (rng() - 0.5) * 0.4;

      // Latitude of arc (scattered across hemisphere, prefer equatorial regions)
      const lat = (rng() - 0.5) * Math.PI * 0.75;

      // Arc footprint: angular half-span of the loop on the sphere
      const halfSpan = 0.3 + rng() * 0.5;

      // Direction of arc span (some arcs run N-S, some E-W, some diagonal)
      const spanDir = rng() * Math.PI; // angle in the tangent plane

      // Foot A and foot B on the sphere surface
      const footADir = lonLatOffset(midLon, lat, spanDir, -halfSpan);
      const footBDir = lonLatOffset(midLon, lat, spanDir, +halfSpan);

      // Apex direction: midpoint between feet, pushed outward
      const apexRaw = new THREE.Vector3()
        .addVectors(
          new THREE.Vector3(...footADir),
          new THREE.Vector3(...footBDir)
        )
        .normalize();

      for (let p = 0; p < POINTS_PER_ARC; p++) {
        const t = p / (POINTS_PER_ARC - 1);

        aFootA[ptIdx * 3]     = footADir[0];
        aFootA[ptIdx * 3 + 1] = footADir[1];
        aFootA[ptIdx * 3 + 2] = footADir[2];

        aFootB[ptIdx * 3]     = footBDir[0];
        aFootB[ptIdx * 3 + 1] = footBDir[1];
        aFootB[ptIdx * 3 + 2] = footBDir[2];

        aApexDir[ptIdx * 3]     = apexRaw.x;
        aApexDir[ptIdx * 3 + 1] = apexRaw.y;
        aApexDir[ptIdx * 3 + 2] = apexRaw.z;

        aT[ptIdx]       = t;
        aBandId[ptIdx]  = b;
        aArcIdx[ptIdx]  = a;

        ptIdx++;
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('aFootA',   new THREE.BufferAttribute(aFootA,   3));
  geo.setAttribute('aFootB',   new THREE.BufferAttribute(aFootB,   3));
  geo.setAttribute('aApexDir', new THREE.BufferAttribute(aApexDir, 3));
  geo.setAttribute('aT',       new THREE.BufferAttribute(aT,       1));
  geo.setAttribute('aBandId',  new THREE.BufferAttribute(aBandId,  1));
  geo.setAttribute('aArcIdx',  new THREE.BufferAttribute(aArcIdx,  1));
  // Dummy position attribute (required by Three.js; actual positions computed in vertex shader)
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TOTAL_PTS * 3), 3));

  return geo;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Deterministic PRNG (mulberry32) */
function mulberry32(seed: number): () => number {
  let s = seed;
  return () => {
    s |= 0;
    s = s + 0x6D2B79F5 | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = t + Math.imul(t ^ (t >>> 7), 61 | t) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Compute a sphere surface direction from a center longitude/latitude
 * offset by `dist` radians in a direction `angle` within the tangent plane.
 */
function lonLatOffset(lon: number, lat: number, angle: number, dist: number): [number, number, number] {
  // Tangent frame at (lon, lat)
  const cosLat = Math.cos(lat);
  const sinLat = Math.sin(lat);
  const cosLon = Math.cos(lon);
  const sinLon = Math.sin(lon);

  // East and north tangent vectors at the point
  const east  : [number, number, number] = [-sinLon, 0, cosLon];
  const north : [number, number, number] = [-sinLat * cosLon, cosLat, -sinLat * sinLon];

  // Offset direction
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const dx = ca * east[0] + sa * north[0];
  const dy = ca * east[1] + sa * north[1];
  const dz = ca * east[2] + sa * north[2];

  // Base point
  const bx = cosLat * cosLon;
  const by = sinLat;
  const bz = cosLat * sinLon;

  // Rotate base point by dist radians in the dx/dy/dz direction (Rodrigues)
  const cosDist = Math.cos(dist);
  const sinDist = Math.sin(dist);
  const dot = bx * dx + by * dy + bz * dz;
  const rx = cosDist * bx + sinDist * (dy * bz - dz * by) + (1 - cosDist) * dot * dx;
  const ry = cosDist * by + sinDist * (dz * bx - dx * bz) + (1 - cosDist) * dot * dy;
  const rz = cosDist * bz + sinDist * (dx * by - dy * bx) + (1 - cosDist) * dot * dz;

  const len = Math.sqrt(rx * rx + ry * ry + rz * rz);
  return [rx / len, ry / len, rz / len];
}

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
  renderer.toneMappingExposure = 0.9;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000005);

  // Camera — slightly tilted orbit
  camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 3, 9);
  camera.lookAt(0, 0, 0);

  // ── Central star sphere ────────────────────────────────────────────────────
  const starGeo = new THREE.SphereGeometry(SPHERE_RADIUS, isMobile ? 48 : 96, isMobile ? 32 : 64);
  starMat = new THREE.ShaderMaterial({
    vertexShader:   STAR_VERT,
    fragmentShader: STAR_FRAG,
    uniforms: {
      uTime:  sUTime,
      uBands: sBands,
      sWarmth,
    },
  });
  starMesh = new THREE.Mesh(starGeo, starMat);
  scene.add(starMesh);

  // Subtle ambient haze around star (large transparent sphere)
  const hazeMat = new THREE.MeshBasicMaterial({
    color: 0xff8800,
    transparent: true,
    opacity: 0.04,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const hazeGeo = new THREE.SphereGeometry(SPHERE_RADIUS * 1.6, 16, 10);
  scene.add(new THREE.Mesh(hazeGeo, hazeMat));

  // ── Plasma arc particles ───────────────────────────────────────────────────
  arcGeo = buildArcGeometry();
  arcMat = new THREE.ShaderMaterial({
    vertexShader:   ARC_VERT,
    fragmentShader: ARC_FRAG,
    uniforms: {
      uBands,
      uMaxHeight,
      uArcsPerBand,
      uPhaseOffset,
      uBeatFlash,
      uWarmth,
      uSphereR,
    },
    transparent:  true,
    depthWrite:   false,
    blending:     THREE.AdditiveBlending,
    vertexColors: false,
  });
  arcPoints = new THREE.Points(arcGeo, arcMat);
  scene.add(arcPoints);

  // ── Post-processing ────────────────────────────────────────────────────────
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));

  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    isMobile ? 1.0 : 1.4,  // strength
    0.6,                     // radius
    0.0                      // threshold (glow everything)
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // ── Resize observer ────────────────────────────────────────────────────────
  resizeObs = new ResizeObserver(() => {
    if (!renderer || !camera || !composer) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  });
  resizeObs.observe(document.body);

  // ── Show/hide on viz change ────────────────────────────────────────────────
  vizModeUnsub = store.on('vizModeChange', (data: unknown) => {
    if (threeCanvas) {
      threeCanvas.style.display = data === 'corona' ? 'block' : 'none';
    }
  });

  initialized = true;
}

// ── Draw ──────────────────────────────────────────────────────────────────────

export function drawCorona(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !camera || !composer) return;

  const { amps } = getBandAverages(7);
  const cfg = store.config;

  // ── Smooth bands ──────────────────────────────────────────────────────────
  const alpha = Math.min(1.0, dt * 0.10);
  for (let i = 0; i < 7; i++) {
    smoothBands[i] += ((amps[i] ?? 0) - smoothBands[i]) * alpha;
    smoothBands[i] = Math.max(0, Math.min(1, smoothBands[i]));
  }

  // ── Beat detection ────────────────────────────────────────────────────────
  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos      = audioEngine.getPlaybackPosition();
    const adjusted = pos - state.beatOffset;
    const beatIdx  = adjusted >= 0 ? Math.floor(adjusted / state.beatIntervalSec) : -1;
    if (beatIdx > lastBeatIdx) {
      lastBeatIdx = beatIdx;
      beatKick    = 1.0;
    }
  }
  beatKick *= Math.pow(0.0001, dt / 1000);

  // ── Advance per-band phase (slow orbit around sphere) ─────────────────────
  const overallAmp = smoothBands.reduce((s, v) => s + v, 0) / 7;
  for (let b = 0; b < 7; b++) {
    // Each band has a slightly different base rotation speed
    const bandSpeed = 0.008 + b * 0.003 + smoothBands[b] * 0.025;
    bandPhases[b] += bandSpeed * dt * 0.001;
  }

  // ── Update arc uniforms ───────────────────────────────────────────────────
  const sliderArcs  = Math.round(1 + cfg.coronaLoops * (MAX_ARCS_PER_BAND - 1));
  uArcsPerBand.value = sliderArcs;
  uMaxHeight.value   = 2.5 + cfg.coronaHeight * 4.5;
  uBeatFlash.value   = beatKick;
  uWarmth.value      = cfg.coronaWarmth;
  uBands.value       = Array.from(smoothBands);
  uPhaseOffset.value = Array.from(bandPhases);

  // ── Update star uniforms ──────────────────────────────────────────────────
  sUTime.value  += dt * 0.001;
  uTime.value    = sUTime.value;
  sBands.value   = Array.from(smoothBands);
  sWarmth.value  = cfg.coronaWarmth;

  // ── Orbit camera ─────────────────────────────────────────────────────────
  // Beat: add forward velocity kick (temporary distance reduction)
  if (beatKick > 0.9) {
    camSpeed += 0.04;
  }
  camSpeed *= Math.pow(0.0005, dt / 1000);

  const baseOrbitSpeed = 0.06 + overallAmp * 0.12;
  camTheta += (baseOrbitSpeed + camSpeed) * dt * 0.001;

  // Camera distance pulses gently with beat
  const targetDist = 9.0 - beatKick * 1.4 - overallAmp * 0.6;
  camDist += (targetDist - camDist) * Math.min(1.0, dt * 0.004);

  camera.position.set(
    Math.cos(camTheta) * Math.cos(camElev) * camDist,
    Math.sin(camElev) * camDist,
    Math.sin(camTheta) * Math.cos(camElev) * camDist
  );
  camera.lookAt(0, 0, 0);

  // ── Render ────────────────────────────────────────────────────────────────
  composer.render();
}

// ── Reset / Dispose ───────────────────────────────────────────────────────────

export function resetCorona(): void {
  camTheta  = 0;
  camElev   = 0.42;
  camDist   = 9.0;
  camSpeed  = 0.0;
  beatKick  = 0;
  lastBeatIdx = -1;
  bandPhases.fill(0);
  smoothBands.fill(0);
}

export function disposeCorona(): void {
  vizModeUnsub?.();
  resizeObs?.disconnect();

  arcGeo?.dispose();
  arcMat?.dispose();
  starMesh?.geometry.dispose();
  starMat?.dispose();

  // Dispose haze material/geometry
  scene?.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => (m as THREE.Material).dispose());
      } else {
        (obj.material as THREE.Material)?.dispose();
      }
    }
  });

  composer?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();

  threeCanvas  = null;
  renderer     = null;
  scene        = null;
  camera       = null;
  composer     = null;
  arcPoints    = null;
  arcMat       = null;
  arcGeo       = null;
  starMesh     = null;
  starMat      = null;
  vizModeUnsub = null;
  resizeObs    = null;
  initialized  = false;

  smoothBands.fill(0);
  bandPhases.fill(0);
  beatKick    = 0;
  lastBeatIdx = -1;
}
