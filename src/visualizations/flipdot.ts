/**
 * Flipdot: a wall of electromechanical flip-disc plates seen in real 3D.
 * Each plate is matte black on one face and acid-yellow on the other, hinged on
 * its vertical axis. Audio forms a continuous field (7 band columns, noise
 * field, row-wise climb); every plate eases toward its target angle through a
 * spring so the wall "clatters" — plates overshoot, ring and settle. Beats add
 * a hashed velocity impulse on top of the flowing system, never a state cut.
 * A single raking SpotLight casts per-plate shadows onto a dark back panel.
 * Inspired by Brose/Alfa-Zeta flip-disc displays and Solari di Udine split-flap
 * boards (https://en.wikipedia.org/wiki/Flip-disc_display,
 * https://en.wikipedia.org/wiki/Split-flap_display), plus the kinetic-wall
 * tradition of Julius Popp "bit.fall" (2001).
 *
 * Sliders: Grid (plate density — structural, rebuilds the instanced wall),
 * Curve (wall bends 0=flat → concave cylinder — structural), Snap (spring
 * stiffness/overshoot), Camera (dolly / oblique arc / hard-cut framings — structural).
 */

import * as THREE from 'three';
import { store } from '../state/store';
import { getBandAverages } from './helpers';
import { audioEngine } from '../audio/engine';
import { isMobile } from '../utils/constants';

// ── Module state ──────────────────────────────────────────────────────────────

let initialized  = false;
let threeCanvas  : HTMLCanvasElement | null = null;
let renderer     : THREE.WebGLRenderer | null = null;
let scene        : THREE.Scene | null = null;
let camera       : THREE.PerspectiveCamera | null = null;
let spot         : THREE.SpotLight | null = null;
let plateGeo     : THREE.BoxGeometry | null = null;
let plateMat     : THREE.MeshStandardMaterial | null = null;
let backGeo      : THREE.PlaneGeometry | null = null;
let backMat      : THREE.MeshStandardMaterial | null = null;
let backMesh     : THREE.Mesh | null = null;
let inst         : THREE.InstancedMesh | null = null;
let vizModeUnsub : (() => void) | null = null;

let cols = 0;
let rows = 0;
let ang  = new Float32Array(0);
let vel  = new Float32Array(0);
let hash = new Float32Array(0);

let time          = 0;
let lastBeatIndex = -1;
let beatKick      = 0;
let camPush       = 0;
let curveSm       = 0.2;
let cutIndex      = 0;
let cutClock      = 0;

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _s = new THREE.Vector3(1, 1, 1);
const _yAxis = new THREE.Vector3(0, 1, 0);
const _look = new THREE.Vector3();

const SPACING = 1.0;
const YELLOW = new THREE.Color(0xe6ff2e);
const BLACK  = new THREE.Color(0x0b0b0c);
const EDGE   = new THREE.Color(0x1a1a1c);

// ── Helpers ───────────────────────────────────────────────────────────────────

function gridFromSlider(t: number): number {
  const lo = isMobile ? 12 : 18;
  const hi = isMobile ? 30 : 64;
  return Math.round(lo + t * (hi - lo));
}

/** Plate geometry with per-face vertex colours: +z black, −z yellow, sides dark. */
function buildPlateGeometry(): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(SPACING * 0.88, SPACING * 0.88, 0.07);
  const n = g.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  // BoxGeometry face order: +x, −x, +y, −y, +z, −z; 4 verts each
  for (let v = 0; v < n; v++) {
    const face = Math.floor(v / 4);
    const c = face === 4 ? BLACK : face === 5 ? YELLOW : EDGE;
    colors[v * 3] = c.r; colors[v * 3 + 1] = c.g; colors[v * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function buildWall(): void {
  if (!scene || !plateGeo || !plateMat) return;
  if (inst) {
    scene.remove(inst);
    inst.dispose();
    inst = null;
  }
  const t = store.config.flipdotGrid ?? 0.45;
  cols = gridFromSlider(t);
  rows = Math.max(8, Math.round(cols * 0.5625));
  const n = cols * rows;
  ang  = new Float32Array(n);
  vel  = new Float32Array(n);
  hash = new Float32Array(n);
  for (let i = 0; i < n; i++) hash[i] = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;

  inst = new THREE.InstancedMesh(plateGeo, plateMat, n);
  inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  inst.castShadow = !isMobile;
  inst.receiveShadow = !isMobile;
  inst.frustumCulled = false;
  scene.add(inst);
  fitBackPanel();
}

function fitBackPanel(): void {
  if (!backMesh) return;
  const w = cols * SPACING;
  const h = rows * SPACING;
  backMesh.scale.set(w * 1.6, h * 1.6, 1);
}

// ── Setup ─────────────────────────────────────────────────────────────────────

function setup(): void {
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  const w = window.innerWidth;
  const h = window.innerHeight;

  renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: !isMobile, alpha: false });
  renderer.setSize(w, h);
  renderer.setPixelRatio(isMobile ? 1.0 : Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = !isMobile;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x030304);
  scene.fog = new THREE.Fog(0x030304, 40, 140);

  camera = new THREE.PerspectiveCamera(42, w / h, 0.5, 400);
  camera.position.set(0, 0, 60);

  scene.add(new THREE.AmbientLight(0x1a1c22, 1.2));

  spot = new THREE.SpotLight(0xfff0d8, 9000, 0, Math.PI / 4.2, 0.6, 1.6);
  spot.position.set(-38, 26, 34);
  spot.target.position.set(0, 0, 0);
  if (!isMobile) {
    spot.castShadow = true;
    spot.shadow.mapSize.set(2048, 2048);
    spot.shadow.camera.near = 10;
    spot.shadow.camera.far = 160;
    spot.shadow.bias = -0.0004;
  }
  scene.add(spot);
  scene.add(spot.target);

  // cool rim from the other side keeps plate edges readable
  const rim = new THREE.DirectionalLight(0x8aa4c8, 0.6);
  rim.position.set(30, -10, 20);
  scene.add(rim);

  plateGeo = buildPlateGeometry();
  plateMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.55,
    metalness: 0.15,
  });

  backGeo = new THREE.PlaneGeometry(1, 1);
  backMat = new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.95, metalness: 0 });
  backMesh = new THREE.Mesh(backGeo, backMat);
  backMesh.position.z = -0.6;
  backMesh.receiveShadow = !isMobile;
  scene.add(backMesh);

  buildWall();

  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'flipdot' ? 'block' : 'none';
  });

  initialized = true;
}

// ── Draw ──────────────────────────────────────────────────────────────────────

export function drawFlipdot(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !camera || !inst || !spot) return;

  const w = window.innerWidth;
  const h = window.innerHeight;
  if (renderer.domElement.width !== Math.floor(w * renderer.getPixelRatio()) ||
      renderer.domElement.height !== Math.floor(h * renderer.getPixelRatio())) {
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  const cfg = store.config;
  const gridT   = cfg.flipdotGrid   ?? 0.45;
  const curveT  = cfg.flipdotCurve  ?? 0.3;
  const snapT   = cfg.flipdotSnap   ?? 0.5;
  const cameraT = cfg.flipdotCamera ?? 0.25;

  if (gridFromSlider(gridT) !== cols) buildWall();

  time += dt * 0.016;
  const { amps, transients } = getBandAverages(7);

  // ── Beat: hashed impulse + camera push, layered on a flowing system ──
  const { state } = store;
  let beatFired = false;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const pos = audioEngine.getPlaybackPosition();
    const adj = pos - state.beatOffset;
    const idx = adj >= 0 ? Math.floor(adj / state.beatIntervalSec) : -1;
    if (idx > lastBeatIndex) {
      lastBeatIndex = idx;
      beatKick = 1;
      camPush = 1;
      beatFired = true;
      if (idx % 8 === 0) cutIndex++;
    }
  }
  beatKick *= Math.pow(0.9, dt);
  camPush  *= Math.pow(0.92, dt);
  cutClock += dt * 0.016;
  if (cutClock > 9) { cutClock = 0; cutIndex++; }

  curveSm += (curveT - curveSm) * Math.min(1, 0.06 * dt);

  // ── Plate field + spring ──
  const stiff   = 0.05 + snapT * 0.22;
  const damping = Math.pow(0.9 - snapT * 0.12, dt);
  const bandPos = (x: number): number => {
    const f = x * 6;
    const i0 = Math.min(5, Math.floor(f));
    const k = f - i0;
    return (amps[i0] ?? 0) * (1 - k) + (amps[i0 + 1] ?? 0) * k;
  };
  const midE = ((amps[3] ?? 0) + (amps[4] ?? 0)) * 0.5;
  const hiE  = ((amps[5] ?? 0) + (amps[6] ?? 0)) * 0.5;
  const bassE = ((amps[0] ?? 0) + (amps[1] ?? 0)) * 0.5;

  const W = cols * SPACING;
  const bend = curveSm * 2.0; // radians across the wall
  const R = bend > 0.02 ? W / bend : 0;
  const tr = (transients[1] ?? 1) - 1;

  for (let r = 0; r < rows; r++) {
    const y01 = 1 - r / (rows - 1);
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const x01 = c / (cols - 1);
      const level = Math.min(1.05, bandPos(x01) * 1.15 + 0.04);
      // scrolling interference field gives the wall internal texture
      const nz =
        Math.sin(x01 * 9 + time * 1.3 + bassE * 3) * 0.5 +
        Math.sin(y01 * 7 - time * 1.0 + x01 * 3) * 0.5 +
        Math.sin((x01 + y01) * 14 - time * 2.1) * 0.25 * hiE;
      const thr = y01 - nz * (0.06 + midE * 0.22);
      const field = THREE.MathUtils.clamp((level - thr) / 0.14 + 0.5, 0, 1);
      const target = field * Math.PI;

      if (beatFired) vel[i] += (hash[i] - 0.35) * 0.55 * (0.4 + tr * 0.4);
      vel[i] += (target - ang[i]) * stiff * dt;
      vel[i] *= damping;
      ang[i] += vel[i] * dt;
      if (ang[i] < -0.4) { ang[i] = -0.4; vel[i] *= -0.3; }
      else if (ang[i] > Math.PI + 0.4) { ang[i] = Math.PI + 0.4; vel[i] *= -0.3; }

      // layout (optionally bent into a concave cylinder facing the camera)
      const u = (c - (cols - 1) / 2) * SPACING;
      const py = ((rows - 1) / 2 - r) * SPACING;
      let px = u;
      let pz = 0;
      let yaw = 0;
      if (R > 0) {
        const th = u / R;
        px = R * Math.sin(th);
        pz = R * (1 - Math.cos(th)); // concave: edges come toward the camera
        yaw = -th;
      }
      pz += Math.abs(vel[i]) * 0.5; // clattering plates lift off the wall

      _pos.set(px, py, pz);
      _q.setFromAxisAngle(_yAxis, yaw + ang[i]);
      _m.compose(_pos, _q, _s);
      inst.setMatrixAt(i, _m);
    }
  }
  inst.instanceMatrix.needsUpdate = true;

  // ── Camera ──
  const span = Math.max(cols, rows * 1.78);
  const baseDist = span * 0.95 + 8;
  const ex = Math.sin(time * 0.37) * 0.35 + Math.sin(time * 0.91) * 0.12; // handheld drift
  const ey = Math.sin(time * 0.43 + 1.3) * 0.3;
  let cx: number, cy: number, cz: number, lx = 0, ly = 0, lz = 0, fov = 42;

  if (cameraT < 0.34) {
    // slow lateral dolly, near-frontal
    cx = Math.sin(time * 0.16) * W * 0.28;
    cy = Math.sin(time * 0.11) * rows * 0.1;
    cz = baseDist;
    lx = cx * 0.4;
  } else if (cameraT < 0.67) {
    // oblique arc that swings wide and brings the raking angle out
    const a = Math.sin(time * 0.13) * 0.95;
    cx = Math.sin(a) * baseDist * 0.9;
    cz = Math.cos(a) * baseDist * 0.9;
    cy = rows * 0.12 + Math.sin(time * 0.09) * rows * 0.1;
  } else {
    // hard cuts between four framings
    const k = cutIndex % 4;
    if (k === 0)      { cx = 0;            cy = 0;           cz = baseDist * 1.05; }
    else if (k === 1) { cx = -W * 0.28;    cy = -rows * 0.2; cz = baseDist * 0.38; lx = W * 0.1; fov = 55; }
    else if (k === 2) { cx = W * 0.62;     cy = rows * 0.05; cz = baseDist * 0.5;  lx = -W * 0.1; }
    else              { cx = 0;            cy = rows * 1.1;  cz = baseDist * 0.55; ly = -rows * 0.1; }
  }

  camera.position.set(cx + ex, cy + ey, cz - camPush * 1.4);
  _look.set(lx, ly, lz);
  camera.lookAt(_look);
  const targetFov = fov - camPush * 2.2;
  if (Math.abs(camera.fov - targetFov) > 0.01) {
    camera.fov += (targetFov - camera.fov) * Math.min(1, 0.3 * dt);
    camera.updateProjectionMatrix();
  }

  spot.intensity = 9000 * (1 + beatKick * 0.25);
  spot.position.x = -38 + Math.sin(time * 0.1) * 10;

  renderer.render(scene, camera);
}

// ── Reset ─────────────────────────────────────────────────────────────────────

export function resetFlipdot(): void {
  ang.fill(0);
  vel.fill(0);
  lastBeatIndex = -1;
  beatKick = 0;
  camPush = 0;
  cutIndex = 0;
  cutClock = 0;
  if (!initialized) return;
  renderer?.setSize(window.innerWidth, window.innerHeight);
  if (camera) {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
}

// ── Dispose ───────────────────────────────────────────────────────────────────

export function disposeFlipdot(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;
  if (inst) { scene?.remove(inst); inst.dispose(); }
  plateGeo?.dispose();
  plateMat?.dispose();
  backGeo?.dispose();
  backMat?.dispose();
  spot?.shadow?.map?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();
  threeCanvas = null; renderer = null; scene = null; camera = null; spot = null;
  plateGeo = null; plateMat = null; backGeo = null; backMat = null; backMesh = null; inst = null;
  cols = 0; rows = 0;
  ang = new Float32Array(0); vel = new Float32Array(0); hash = new Float32Array(0);
  time = 0; lastBeatIndex = -1; beatKick = 0; camPush = 0; curveSm = 0.2; cutIndex = 0; cutClock = 0;
  initialized = false;
}
