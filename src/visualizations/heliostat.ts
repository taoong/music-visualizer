/**
 * Heliostat — Three.js WebGL overlay visualization
 *
 * A field of flat metallic mirror discs (heliostats) each independently track
 * an orbiting sun point; 7 groups of mirrors correspond to the 7 audio frequency
 * bands — loud bands aim their mirrors precisely at the half-vector between
 * camera and sun, creating sharp specular reflections; quiet bands scatter.
 * Formation slider morphs between a rectangular grid and concentric ring layouts.
 *
 * Inspired by the Ivanpah Solar Electric Generating System mirror array
 * (https://en.wikipedia.org/wiki/Ivanpah_Solar_Power_Facility) and
 * the VJ/Notch aesthetic of large fields of responsive geometric elements.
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

// ── Constants ──────────────────────────────────────────────────────────────────

const MIRRORS_PER_BAND  = isMobile ? 8  : 16;
const N_BANDS           = 7;
const N_TOTAL           = N_BANDS * MIRRORS_PER_BAND;
const MIRROR_RADIUS     = isMobile ? 0.5 : 0.65;
const MIRROR_HEIGHT     = 0.07;

// Rectangular formation (7 columns × MIRRORS_PER_BAND rows)
const RECT_COL_SPACING  = isMobile ? 3.5 : 4.0;
const RECT_ROW_SPACING  = isMobile ? 2.0 : 2.5;

// Concentric ring formation (7 rings, inner = sub-bass)
const RING_R_MIN        = isMobile ? 5  : 7;
const RING_R_STEP       = isMobile ? 3  : 4;

// Sun orbital constants
const SUN_ORBIT_Y       = isMobile ? 20 : 30;   // height above field
const SUN_ORBIT_R       = isMobile ? 40 : 55;   // radius of sun orbit

// Camera
const CAM_ORBIT_R       = isMobile ? 40 : 60;
const CAM_Y             = isMobile ? 3  : 4;
const CAM_FOV           = 50;

// ── Module state ───────────────────────────────────────────────────────────────

let initialized    = false;
let threeCanvas    : HTMLCanvasElement | null = null;
let renderer       : THREE.WebGLRenderer | null = null;
let scene          : THREE.Scene | null = null;
let camera         : THREE.PerspectiveCamera | null = null;
let composer       : EffectComposer | null = null;
let bloomPass      : InstanceType<typeof UnrealBloomPass> | null = null;
let mirrorMesh     : THREE.InstancedMesh | null = null;
let mirrorMat      : THREE.MeshStandardMaterial | null = null;
let sunLight       : THREE.DirectionalLight | null = null;
let vizModeUnsub   : (() => void) | null = null;

let time          = 0;
let sunTheta      = 0;
let camTheta      = 0;
let beatImpulse   = 0;
let lastBeatIndex = -1;

// Pre-computed positions for both formations
const posRect = new Float32Array(N_TOTAL * 3);
const posRing  = new Float32Array(N_TOTAL * 3);

// Per-mirror smoothed normal (Y-axis of disc in world space)
const curNorm = Array.from({ length: N_TOTAL }, () => new THREE.Vector3(0, 1, 0));

// Per-mirror static noise offsets for imprecision
const noiseX = new Float32Array(N_TOTAL);
const noiseZ = new Float32Array(N_TOTAL);

// Reusable temp objects — never allocate in hot path
const _dummy    = new THREE.Object3D();
const _half     = new THREE.Vector3();
const _toCam    = new THREE.Vector3();
const _toSun    = new THREE.Vector3();
const _noisy    = new THREE.Vector3();
const _quat     = new THREE.Quaternion();
const _up       = new THREE.Vector3(0, 1, 0);
const _sunPos   = new THREE.Vector3();

// ── Position precomputation ────────────────────────────────────────────────────

function computeFormationPositions(): void {
  for (let b = 0; b < N_BANDS; b++) {
    // Rectangular: band b = column b
    const colX = (b - (N_BANDS - 1) * 0.5) * RECT_COL_SPACING;
    for (let j = 0; j < MIRRORS_PER_BAND; j++) {
      const rowZ = (j - (MIRRORS_PER_BAND - 1) * 0.5) * RECT_ROW_SPACING;
      const idx = b * MIRRORS_PER_BAND + j;
      posRect[idx * 3    ] = colX;
      posRect[idx * 3 + 1] = 0;
      posRect[idx * 3 + 2] = rowZ;
    }

    // Concentric ring: band b = ring b
    const r = RING_R_MIN + b * RING_R_STEP;
    for (let j = 0; j < MIRRORS_PER_BAND; j++) {
      const angle = (j / MIRRORS_PER_BAND) * Math.PI * 2;
      const idx = b * MIRRORS_PER_BAND + j;
      posRing[idx * 3    ] = r * Math.cos(angle);
      posRing[idx * 3 + 1] = 0;
      posRing[idx * 3 + 2] = r * Math.sin(angle);
    }
  }

  // Noise offsets (deterministic pseudo-random)
  for (let i = 0; i < N_TOTAL; i++) {
    noiseX[i] = Math.sin(i * 1.345_7 + 0.721) * 2 - 1;
    noiseZ[i] = Math.cos(i * 2.134_1 + 1.572) * 2 - 1;
  }
}

// ── Setup ──────────────────────────────────────────────────────────────────────

function setup(): void {
  computeFormationPositions();

  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  const w = window.innerWidth;
  const h = window.innerHeight;

  renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: !isMobile, alpha: false });
  renderer.setSize(w, h);
  renderer.setPixelRatio(isMobile ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x030304);

  camera = new THREE.PerspectiveCamera(CAM_FOV, w / h, 0.1, 400);
  camera.position.set(CAM_ORBIT_R, CAM_Y, 0);
  camera.lookAt(0, 0, 0);

  // Warm amber sun light — position sets direction
  sunLight = new THREE.DirectionalLight(0xffd49e, 4.5);
  sunLight.position.set(SUN_ORBIT_R, SUN_ORBIT_Y, 0);
  scene.add(sunLight);

  // Cool steel-blue fill
  const fill = new THREE.DirectionalLight(0x8099cc, 0.7);
  fill.position.set(-20, 10, -15);
  scene.add(fill);

  // Very low ambient
  scene.add(new THREE.AmbientLight(0x0d0e12, 1.0));

  // Thin dark ground plane (barely visible)
  const groundGeo = new THREE.PlaneGeometry(200, 200);
  groundGeo.rotateX(-Math.PI / 2);
  const groundMat = new THREE.MeshStandardMaterial({
    color   : 0x070709,
    metalness: 0.2,
    roughness: 0.95,
  });
  scene.add(new THREE.Mesh(groundGeo, groundMat));

  // Mirror disc geometry — flat cylinder, default normal is +Y
  const discGeo = new THREE.CylinderGeometry(
    MIRROR_RADIUS, MIRROR_RADIUS, MIRROR_HEIGHT, 24
  );

  mirrorMat = new THREE.MeshStandardMaterial({
    color    : new THREE.Color(0x888882),
    metalness: 0.96,
    roughness: 0.08,
    side     : THREE.DoubleSide,
  });

  mirrorMesh = new THREE.InstancedMesh(discGeo, mirrorMat, N_TOTAL);
  mirrorMesh.frustumCulled = false;
  scene.add(mirrorMesh);

  // Initialise instance matrices (Y-up flat discs at their rect positions)
  for (let i = 0; i < N_TOTAL; i++) {
    _dummy.position.set(posRect[i * 3], posRect[i * 3 + 1], posRect[i * 3 + 2]);
    _dummy.quaternion.identity();
    _dummy.scale.setScalar(1);
    _dummy.updateMatrix();
    mirrorMesh.setMatrixAt(i, _dummy.matrix);
  }
  mirrorMesh.instanceMatrix.needsUpdate = true;

  // Post-processing (desktop only)
  if (!isMobile) {
    const res = new THREE.Vector2(w, h);
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(res, 0.6, 0.4, 0.2);
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());
  }

  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'heliostat' ? 'block' : 'none';
  });

  initialized = true;
}

// ── Draw ───────────────────────────────────────────────────────────────────────

export function drawHeliostat(_p: unknown, dt: number): void {
  if (!initialized) setup();

  time      += dt * 0.016;
  sunTheta  += dt * (0.00025 + beatImpulse * 0.0018);
  camTheta  += dt * 0.00018;
  beatImpulse *= Math.pow(0.90, dt);

  // Beat detection
  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos      = audioEngine.getPlaybackPosition();
    const adjusted = pos - state.beatOffset;
    const beatIdx  = adjusted >= 0 ? Math.floor(adjusted / state.beatIntervalSec) : -1;
    if (beatIdx > lastBeatIndex) {
      lastBeatIndex = beatIdx;
      beatImpulse   = 1.0;
    }
  }

  // Update sun directional light position (drives reflection direction)
  if (sunLight && camera) {
    sunLight.position.set(
      Math.cos(sunTheta) * SUN_ORBIT_R,
      SUN_ORBIT_Y,
      Math.sin(sunTheta) * SUN_ORBIT_R
    );
    _sunPos.copy(sunLight.position);

    // Camera orbit — slightly audio-reactive to bass
    const { amps } = getBandAverages(7);
    const bassBump = (amps[1] ?? 0) * 0.00008;
    const camOrbit = camTheta + bassBump * time;
    camera.position.set(
      Math.cos(camOrbit) * CAM_ORBIT_R,
      CAM_Y,
      Math.sin(camOrbit) * CAM_ORBIT_R
    );
    camera.lookAt(0, 1, 0);

    // ── Per-mirror update ────────────────────────────────────────────────────────
    const formation  = store.config.heliostFormation;
    const precSlider = store.config.heliostPrecision;
    const { amps: bandAmps } = getBandAverages(7);

    for (let i = 0; i < N_TOTAL; i++) {
      const band = Math.floor(i / MIRRORS_PER_BAND);
      const amp  = bandAmps[band] ?? 0;

      // World position (lerp between formations)
      const rx = posRect[i * 3    ];
      const ry = posRect[i * 3 + 1];
      const rz = posRect[i * 3 + 2];
      const cx = posRing[i * 3    ];
      const cy = posRing[i * 3 + 1];
      const cz = posRing[i * 3 + 2];
      const px = rx + (cx - rx) * formation;
      const py = ry + (cy - ry) * formation;
      const pz = rz + (cz - rz) * formation;

      // Half-vector between camera and sun (target normal for mirror-perfect reflection)
      _toCam.set(
        camera.position.x - px,
        camera.position.y - py,
        camera.position.z - pz,
      ).normalize();
      _toSun.set(
        _sunPos.x - px,
        _sunPos.y - py,
        _sunPos.z - pz,
      ).normalize();
      _half.addVectors(_toCam, _toSun).normalize();

      // Scatter amount: when band is loud and precision is high → near-perfect aim
      const scatterAmt = 1.0 - amp * precSlider;
      const nx         = noiseX[i];
      const nz         = noiseZ[i];

      _noisy.set(
        _half.x + nx * scatterAmt * 1.4,
        Math.max(0.08, _half.y + 0.0),   // keep normal pointing generally upward
        _half.z + nz * scatterAmt * 1.4,
      ).normalize();

      // Smooth lerp current normal toward noisy target (CHOP-style signal flow)
      curNorm[i].lerp(_noisy, 0.028 * dt);
      curNorm[i].normalize();

      // Build instance matrix: position disc and rotate its Y-axis to curNorm
      _dummy.position.set(px, py, pz);
      _quat.setFromUnitVectors(_up, curNorm[i]);
      _dummy.quaternion.copy(_quat);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      mirrorMesh!.setMatrixAt(i, _dummy.matrix);
    }
    mirrorMesh!.instanceMatrix.needsUpdate = true;

    // ── Material roughness from glare slider ───────────────────────────────────
    if (mirrorMat) {
      const glare       = store.config.heliostGlare;
      mirrorMat.roughness = 0.42 - glare * 0.40;   // 0.42 → 0.02
      mirrorMat.needsUpdate = true;
    }

    // ── Bloom strength from glare slider (desktop) ─────────────────────────────
    if (bloomPass) {
      const glare         = store.config.heliostGlare;
      bloomPass.strength  = 0.1 + glare * 1.2;
      bloomPass.threshold = 0.5 - glare * 0.3;
    }
  }

  // Render
  if (composer) {
    composer.render();
  } else {
    renderer?.render(scene!, camera!);
  }
}

// ── Reset (resize handler) ─────────────────────────────────────────────────────

export function resetHeliostat(): void {
  if (!initialized) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer?.setSize(w, h);
  if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
  composer?.setSize(w, h);
}

// ── Dispose ────────────────────────────────────────────────────────────────────

export function disposeHeliostat(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;

  mirrorMesh?.geometry.dispose();
  mirrorMat?.dispose();

  // Dispose ground
  scene?.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj !== mirrorMesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m: THREE.Material) => m.dispose());
      } else {
        (obj.material as THREE.Material).dispose();
      }
    }
  });

  composer?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();

  threeCanvas    = null;
  renderer       = null;
  scene          = null;
  camera         = null;
  composer       = null;
  bloomPass      = null;
  mirrorMesh     = null;
  mirrorMat      = null;
  sunLight       = null;
  initialized    = false;

  time           = 0;
  sunTheta       = 0;
  camTheta       = 0;
  beatImpulse    = 0;
  lastBeatIndex  = -1;

  for (let i = 0; i < N_TOTAL; i++) curNorm[i].set(0, 1, 0);
}
