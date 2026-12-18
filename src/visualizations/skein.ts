/**
 * Skein — Three.js WebGL overlay visualization
 * A flock of matte paper darts flies a looping 3D path as a twisting ribbon (a "skein").
 * Per-band amplitude swells each dart's lateral offset (the ribbon visibly thickens and
 * tears), a loose flow-noise field dissolves the formation as Order drops, and every beat
 * adds a decaying velocity kick on top of the already-flowing system. Real lighting
 * (warm key + cool hemisphere), ivory darts with a single vermilion accent, charcoal fog.
 * Camera: chase / orbit / auto-cut framings with handheld drift. AfterimagePass feedback
 * trail + light vignette/grain finish on desktop.
 *
 * Inspired by Studio Drift "Drone 100" (2016, Intel, https://studiodrift.com/work/drone-100)
 * and Craig Reynolds' boids (SIGGRAPH 1987, https://www.red3d.com/cwr/boids/).
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { AfterimagePass } from 'three/addons/postprocessing/AfterimagePass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { store } from '../state/store';
import { getBandAverages } from './helpers';
import { audioEngine } from '../audio/engine';
import { isMobile } from '../utils/constants';

const MAX_DARTS = isMobile ? 500 : 1800;
const MIN_DARTS = 60;

let initialized = false;
let threeCanvas: HTMLCanvasElement | null = null;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let composer: EffectComposer | null = null;
let afterimage: AfterimagePass | null = null;
let finishPass: ShaderPass | null = null;
let mesh: THREE.InstancedMesh | null = null;
let geo: THREE.BufferGeometry | null = null;
let mat: THREE.MeshStandardMaterial | null = null;
let groundGeo: THREE.PlaneGeometry | null = null;
let groundMat: THREE.MeshStandardMaterial | null = null;
let vizModeUnsub: (() => void) | null = null;

// per-dart state
let pos = new Float32Array(MAX_DARTS * 3);
let vel = new Float32Array(MAX_DARTS * 3);
let lag = new Float32Array(MAX_DARTS);
let phase = new Float32Array(MAX_DARTS);
let radial = new Float32Array(MAX_DARTS * 3);
let bandOf = new Uint8Array(MAX_DARTS);

const dummy = new THREE.Object3D();
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const colIvory = new THREE.Color(0xe8e2d6);
const colAccent = new THREE.Color(0xe2401f);
const tmpCol = new THREE.Color();

let time = 0;
let curveT = 0;
let lastBeatIndex = -1;
let beatKick = 0;
let fovKick = 0;
let camMode = 0;
let cutTimer = 0;
let cutIndex = 0;
let camPos = new THREE.Vector3(0, 10, 90);
let camLook = new THREE.Vector3();
let centroid = new THREE.Vector3();
let smoothBands = new Array(7).fill(0);

const VignetteGrain = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
  vertexShader: /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + uTime) * 43758.5453); }
    void main(){
      vec4 c = texture2D(tDiffuse, vUv);
      float v = smoothstep(0.95, 0.25, distance(vUv, vec2(0.5)));
      c.rgb *= mix(0.55, 1.0, v);
      c.rgb += (hash(vUv * 1000.0) - 0.5) * 0.035;
      gl_FragColor = c;
    }`,
};

/** Closed Lissajous flight path. */
function pathAt(t: number, out: THREE.Vector3): THREE.Vector3 {
  return out.set(
    52 * Math.sin(0.31 * t),
    16 * Math.sin(0.47 * t + 1.0) + 6,
    52 * Math.sin(0.23 * t + 2.0),
  );
}

function seedDarts(): void {
  for (let i = 0; i < MAX_DARTS; i++) {
    const u = i / MAX_DARTS;
    lag[i] = u * 5.5;
    phase[i] = Math.random() * Math.PI * 2;
    bandOf[i] = i % 7;
    radial[i * 3] = 0.4 + Math.random() * 0.6;
    radial[i * 3 + 1] = 0.25 + Math.random() * 0.45;
    radial[i * 3 + 2] = 0.4 + Math.random() * 0.6;
    pathAt(curveT - lag[i], tmpA);
    pos[i * 3] = tmpA.x + (Math.random() - 0.5) * 20;
    pos[i * 3 + 1] = tmpA.y + (Math.random() - 0.5) * 20;
    pos[i * 3 + 2] = tmpA.z + (Math.random() - 0.5) * 20;
    vel[i * 3] = vel[i * 3 + 1] = vel[i * 3 + 2] = 0;
  }
}

function setup(): void {
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: !isMobile, alpha: false });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(isMobile ? 1 : Math.min(window.devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x15171a);
  scene.fog = new THREE.FogExp2(0x15171a, 0.0085);

  camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.5, 600);
  camera.position.copy(camPos);

  scene.add(new THREE.HemisphereLight(0x7f95b5, 0x1a1512, 0.8));
  const key = new THREE.DirectionalLight(0xffd2a0, 3.2);
  key.position.set(60, 90, 40);
  scene.add(key);

  geo = new THREE.ConeGeometry(0.35, 1.6, 4);
  geo.rotateX(Math.PI / 2);
  geo.scale(1, 0.35, 1);
  mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.0, flatShading: true });
  mesh = new THREE.InstancedMesh(geo, mat, MAX_DARTS);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  for (let i = 0; i < MAX_DARTS; i++) mesh.setColorAt(i, colIvory);
  scene.add(mesh);

  groundGeo = new THREE.PlaneGeometry(900, 900);
  groundGeo.rotateX(-Math.PI / 2);
  groundMat = new THREE.MeshStandardMaterial({ color: 0x24262b, roughness: 1, metalness: 0 });
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.position.y = -34;
  scene.add(ground);

  seedDarts();

  if (!isMobile) {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    afterimage = new AfterimagePass(0.72);
    composer.addPass(afterimage);
    finishPass = new ShaderPass(VignetteGrain);
    composer.addPass(finishPass);
    composer.addPass(new OutputPass());
  }

  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'skein' ? 'block' : 'none';
  });

  initialized = true;
}

export function drawSkein(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !camera || !mesh) return;

  const sec = Math.min(dt * 0.016667, 0.05);
  time += sec;

  const { amps } = getBandAverages(7);
  const cfg = store.config;
  for (let b = 0; b < 7; b++) smoothBands[b] += ((amps[b] ?? 0) - smoothBands[b]) * Math.min(1, sec * 6);
  const energy = smoothBands.reduce((a, b) => a + b, 0) / 7;

  const count = Math.round(MIN_DARTS + cfg.skeinCount * (MAX_DARTS - MIN_DARTS));
  const order = cfg.skeinOrder;

  // Beat → kick (adds to flowing system; never resets anything)
  let kickNow = false;
  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const adjusted = audioEngine.getPlaybackPosition() - state.beatOffset;
    const beatIdx = adjusted >= 0 ? Math.floor(adjusted / state.beatIntervalSec) : -1;
    if (beatIdx > lastBeatIndex) {
      lastBeatIndex = beatIdx;
      kickNow = true;
      beatKick = 1;
      fovKick = 1;
      cutTimer += 1;
    }
  }
  beatKick *= Math.pow(0.9, dt);
  fovKick *= Math.pow(0.92, dt);

  curveT += sec * (0.55 + energy * 1.4 + beatKick * 0.8);

  const spread = 13 - order * 10.5;     // ribbon radius
  const free = (1 - order) * 22;        // flow-noise dissolution
  const k = 7;
  const damp = 3.4;

  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const b = bandOf[i];
    const amp = smoothBands[b];
    pathAt(curveT - lag[i], tmpA);
    const th = phase[i] + curveT * 0.6 * (1 + amp);
    const r = spread * (0.45 + amp * 1.5);
    let tx = tmpA.x + radial[i3] * r * Math.cos(th);
    let ty = tmpA.y + radial[i3 + 1] * r * Math.sin(th);
    let tz = tmpA.z + radial[i3 + 2] * r * Math.sin(th * 0.7 + 1.3);
    // loose flow field: domain-warped sin noise, strength rises with disorder + audio
    const f = free * (0.4 + amp * 1.2);
    tx += f * Math.sin(pos[i3 + 1] * 0.09 + time * 0.7 + phase[i]);
    ty += f * 0.6 * Math.sin(pos[i3 + 2] * 0.08 - time * 0.9);
    tz += f * Math.sin(pos[i3] * 0.09 + time * 0.5);

    let ax = (tx - pos[i3]) * k - vel[i3] * damp;
    let ay = (ty - pos[i3 + 1]) * k - vel[i3 + 1] * damp;
    let az = (tz - pos[i3 + 2]) * k - vel[i3 + 2] * damp;
    vel[i3] += ax * sec; vel[i3 + 1] += ay * sec; vel[i3 + 2] += az * sec;
    if (kickNow) {
      tmpB.set(pos[i3] - centroid.x, pos[i3 + 1] - centroid.y, pos[i3 + 2] - centroid.z);
      const l = tmpB.length() + 0.001;
      const imp = 16 + amp * 18;
      vel[i3] += (tmpB.x / l) * imp; vel[i3 + 1] += (tmpB.y / l) * imp; vel[i3 + 2] += (tmpB.z / l) * imp;
    }
    pos[i3] += vel[i3] * sec; pos[i3 + 1] += vel[i3 + 1] * sec; pos[i3 + 2] += vel[i3 + 2] * sec;
    cx += pos[i3]; cy += pos[i3 + 1]; cz += pos[i3 + 2];

    dummy.position.set(pos[i3], pos[i3 + 1], pos[i3 + 2]);
    const sp = Math.hypot(vel[i3], vel[i3 + 1], vel[i3 + 2]);
    if (sp > 0.05) dummy.lookAt(pos[i3] + vel[i3], pos[i3 + 1] + vel[i3 + 1], pos[i3 + 2] + vel[i3 + 2]);
    const s = 0.9 + amp * 0.9 + Math.min(sp * 0.01, 0.4);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    tmpCol.copy(colIvory).lerp(colAccent, Math.min(1, amp * amp * 2.2));
    mesh.setColorAt(i, tmpCol);
  }
  mesh.count = count;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  centroid.set(cx / count, cy / count, cz / count);

  // ── Camera ──
  const camSel = cfg.skeinCamera;
  cutTimer = Math.max(cutTimer, 0);
  if (camSel > 0.67) {
    const every = state.beatIntervalSec > 0 && state.isPlaying ? 8 : 0;
    const timeCut = every === 0 && Math.floor(time / 6) !== cutIndex;
    if ((every > 0 && cutTimer >= every) || timeCut) {
      cutTimer = 0;
      cutIndex = Math.floor(time / 6);
      camMode = (camMode + 1) % 3;
    }
  } else {
    camMode = camSel > 0.34 ? 1 : 0;
  }

  pathAt(curveT, tmpA);              // leader
  pathAt(curveT - 0.4, tmpB);
  const fwd = tmpA.clone().sub(tmpB).normalize();
  const goalPos = new THREE.Vector3();
  const goalLook = centroid.clone();
  if (camMode === 0) {           // chase from behind & above the head of the skein
    goalPos.copy(tmpA).addScaledVector(fwd, -38).add(new THREE.Vector3(0, 12, 0));
  } else if (camMode === 1) {    // slow orbit around centroid
    const a = time * 0.12;
    goalPos.set(centroid.x + Math.sin(a) * 85, centroid.y + 18, centroid.z + Math.cos(a) * 85);
  } else {                       // top-down-ish wide
    goalPos.set(centroid.x + 8, centroid.y + 120, centroid.z + 30);
  }
  const hard = camSel > 0.67;
  const ease = hard ? 1 : Math.min(1, sec * 1.6);
  camPos.lerp(goalPos, ease);
  camLook.lerp(goalLook, hard ? 1 : Math.min(1, sec * 3));
  camera.position.copy(camPos);
  camera.position.x += Math.sin(time * 1.3) * 0.8 + Math.sin(time * 3.1) * 0.25;
  camera.position.y += Math.sin(time * 1.7 + 1) * 0.6;
  camera.lookAt(camLook);
  camera.fov = 55 + fovKick * 6 + energy * 4;
  camera.updateProjectionMatrix();

  if (finishPass) finishPass.uniforms.uTime.value = time % 10;
  if (afterimage) afterimage.uniforms['damp'].value = 0.55 + order * 0.0 + energy * 0.25;

  if (composer) composer.render(); else renderer.render(scene, camera);
}

export function resetSkein(): void {
  if (!initialized) return;
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer?.setSize(w, h);
  if (camera) { camera.aspect = w / h; camera.updateProjectionMatrix(); }
  composer?.setSize(w, h);
  seedDarts();
}

export function disposeSkein(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;
  geo?.dispose();
  mat?.dispose();
  mesh?.dispose();
  groundGeo?.dispose();
  groundMat?.dispose();
  afterimage?.dispose();
  finishPass?.dispose();
  composer?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();
  threeCanvas = null; renderer = null; scene = null; camera = null;
  composer = null; afterimage = null; finishPass = null;
  mesh = null; geo = null; mat = null; groundGeo = null; groundMat = null;
  time = 0; curveT = 0; lastBeatIndex = -1; beatKick = 0; fovKick = 0;
  camMode = 0; cutTimer = 0; cutIndex = 0;
  camPos.set(0, 10, 90); camLook.set(0, 0, 0);
  smoothBands = new Array(7).fill(0);
  initialized = false;
}
