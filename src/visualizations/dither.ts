/**
 * Dither: a matte 3D hero object rendered through a 1-bit ordered-dither
 * post-process — two inks only (cream paper / near-black ink) plus a single
 * vermilion accent that appears only where the feedback trail lingers after
 * the object has moved on. Seven audio bands continuously displace the
 * surface in a custom vertex shader (summed directional standing waves); a
 * real ping-pong feedback buffer zooms/rotates/decays the previous frame
 * before the Bayer 8x8 threshold. Beats add a decaying kick to camera orbit
 * velocity and key light — never a state cut.
 * Inspired by Lucas Pope "Return of the Obra Dinn" (2018) 1-bit dithered
 * rendering (https://obradinn.com/) and Surma's ordered-dithering write-up.
 *
 * Sliders: Form (hero geometry — structural: icosphere → torus knot → twisted
 * column), Dither (dot cell size 1–5 px), Warp (audio displacement),
 * Feedback (trail persistence / zoom).
 */

import * as THREE from 'three';
import { store } from '../state/store';
import { getBandAverages } from './helpers';
import { audioEngine } from '../audio/engine';
import { isMobile } from '../utils/constants';

let initialized = false;
let threeCanvas: HTMLCanvasElement | null = null;
let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.PerspectiveCamera | null = null;
let heroGeo: THREE.BufferGeometry | null = null;
let heroMat: THREE.ShaderMaterial | null = null;
let hero: THREE.Mesh | null = null;
let floorGeo: THREE.PlaneGeometry | null = null;
let floorMat: THREE.ShaderMaterial | null = null;
let floor: THREE.Mesh | null = null;
let sceneRT: THREE.WebGLRenderTarget | null = null;
let fbA: THREE.WebGLRenderTarget | null = null;
let fbB: THREE.WebGLRenderTarget | null = null;
let postScene: THREE.Scene | null = null;
let postCam: THREE.OrthographicCamera | null = null;
let postQuad: THREE.Mesh | null = null;
let postGeo: THREE.PlaneGeometry | null = null;
let combineMat: THREE.ShaderMaterial | null = null;
let ditherMat: THREE.ShaderMaterial | null = null;
let vizModeUnsub: (() => void) | null = null;

let formBucket = -1;
let rtW = 0;
let rtH = 0;
let time = 0;
let lastBeatIndex = -1;
let beatKick = 0;
let orbitAngle = 0;
let orbitVel = 0;
const ampSm = new Float32Array(7);
const ampUniform = new Array<number>(7).fill(0);

const VERT = /* glsl */ `
uniform float uAmp[7];
uniform float uTime;
uniform float uWarp;
uniform float uFlat;
varying vec3 vWorld;
float disp(vec3 p){
  float d = 0.0;
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    vec3 dir = normalize(vec3(sin(fi*2.399+1.0), cos(fi*1.7+0.3), sin(fi*3.1+0.5)));
    d += uAmp[i] * sin(dot(p, dir) * (1.4 + fi*0.75) + uTime*(0.5 + fi*0.22) + fi);
  }
  return d;
}
void main(){
  vec3 p = position;
  if (uFlat < 0.5) p += normal * disp(position) * uWarp * 0.32;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const FRAG = /* glsl */ `
uniform vec3 uLightDir;
uniform float uLight;
uniform float uFlat;
varying vec3 vWorld;
void main(){
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  vec3 v = normalize(cameraPosition - vWorld);
  if (dot(n, v) < 0.0) n = -n;
  float key = max(dot(n, normalize(uLightDir)), 0.0);
  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
  float lum = 0.05 + key * 0.95 * uLight + rim * 0.35;
  if (uFlat > 0.5) {
    float r = length(vWorld.xz);
    lum = (0.04 + key * 0.5 * uLight) * smoothstep(34.0, 4.0, r);
    vec2 g = abs(fract(vWorld.xz * 0.5) - 0.5);
    lum += (1.0 - smoothstep(0.0, 0.03, min(g.x, g.y))) * 0.12 * smoothstep(30.0, 3.0, r);
  }
  gl_FragColor = vec4(vec3(clamp(lum, 0.0, 1.0)), 1.0);
}`;

const POST_VERT = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const COMBINE_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tPrev;
uniform float uDecay;
uniform float uZoom;
uniform float uRot;
uniform float uTime;
varying vec2 vUv;
void main(){
  vec2 c = vUv - 0.5;
  float cs = cos(uRot), sn = sin(uRot);
  c = mat2(cs, -sn, sn, cs) * c * uZoom;
  c += 0.002 * vec2(sin(vUv.y*14.0 + uTime), cos(vUv.x*11.0 - uTime*0.8));
  float prev = texture2D(tPrev, c + 0.5).r * uDecay;
  float cur = texture2D(tScene, vUv).r;
  gl_FragColor = vec4(max(cur, prev), cur, 0.0, 1.0);
}`;

const DITHER_FRAG = /* glsl */ `
uniform sampler2D tFb;
uniform float uCell;
uniform float uGain;
varying vec2 vUv;
float bayer2(vec2 a){ a = floor(a); return fract(a.x/2.0 + a.y*a.y*0.75); }
float bayer4(vec2 a){ return bayer2(0.5*a)*0.25 + bayer2(a); }
float bayer8(vec2 a){ return bayer4(0.5*a)*0.25 + bayer2(a); }
void main(){
  vec4 s = texture2D(tFb, vUv);
  vec2 cell = floor(gl_FragCoord.xy / uCell);
  float thr = bayer8(cell) * 0.94 + 0.03;
  float on = step(thr, s.r * uGain);
  vec3 ink = vec3(0.035, 0.04, 0.05);
  vec3 paper = vec3(0.93, 0.9, 0.82);
  vec3 accent = vec3(0.93, 0.27, 0.13);
  float trailOnly = step(0.12, s.r - s.g * 1.0) ;
  vec3 col = mix(ink, paper, on);
  col = mix(col, accent, on * trailOnly);
  // vignette
  vec2 q = vUv - 0.5;
  col *= 1.0 - dot(q, q) * 0.35;
  gl_FragColor = vec4(col, 1.0);
}`;

function makeRT(w: number, h: number, depth: boolean): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(w, h, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: depth,
  });
}

function formBucketOf(t: number): number { return t < 0.34 ? 0 : t < 0.67 ? 1 : 2; }

function buildHero(): void {
  if (!scene || !heroMat) return;
  const b = formBucketOf(store.config.ditherForm ?? 0.2);
  formBucket = b;
  if (hero) { scene.remove(hero); }
  heroGeo?.dispose();
  if (b === 0) heroGeo = new THREE.IcosahedronGeometry(2.1, isMobile ? 4 : 5);
  else if (b === 1) heroGeo = isMobile ? new THREE.TorusKnotGeometry(1.7, 0.55, 140, 28, 2, 3) : new THREE.TorusKnotGeometry(1.7, 0.55, 280, 56, 2, 3);
  else heroGeo = isMobile ? new THREE.CylinderGeometry(1.0, 1.0, 6.5, 64, 110) : new THREE.CylinderGeometry(1.0, 1.0, 6.5, 120, 220);
  hero = new THREE.Mesh(heroGeo, heroMat);
  hero.frustumCulled = false;
  scene.add(hero);
}

function resizeTargets(): void {
  if (!renderer) return;
  const pr = renderer.getPixelRatio();
  const w = Math.max(2, Math.floor(window.innerWidth * pr));
  const h = Math.max(2, Math.floor(window.innerHeight * pr));
  if (w === rtW && h === rtH) return;
  rtW = w; rtH = h;
  sceneRT?.setSize(w, h);
  fbA?.setSize(w, h);
  fbB?.setSize(w, h);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  if (camera) { camera.aspect = window.innerWidth / window.innerHeight; camera.updateProjectionMatrix(); }
}

function setup(): void {
  threeCanvas = document.createElement('canvas');
  threeCanvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:10;pointer-events:none;display:block';
  document.body.appendChild(threeCanvas);

  renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, antialias: false, alpha: false });
  renderer.setPixelRatio(isMobile ? 1.0 : Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 200);
  camera.position.set(0, 2, 11);

  const common = {
    uAmp: { value: ampUniform },
    uTime: { value: 0 },
    uWarp: { value: 0.6 },
    uLightDir: { value: new THREE.Vector3(1, 1.2, 0.6) },
    uLight: { value: 1 },
  };
  heroMat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { ...common, uFlat: { value: 0 } },
    side: THREE.DoubleSide,
  });
  floorMat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: { ...common, uFlat: { value: 1 } },
  });
  floorGeo = new THREE.PlaneGeometry(90, 90, 1, 1);
  floorGeo.rotateX(-Math.PI / 2);
  floor = new THREE.Mesh(floorGeo, floorMat);
  floor.position.y = -3.4;
  floor.frustumCulled = false;
  scene.add(floor);

  buildHero();

  const pr = renderer.getPixelRatio();
  rtW = Math.floor(window.innerWidth * pr);
  rtH = Math.floor(window.innerHeight * pr);
  sceneRT = makeRT(rtW, rtH, true);
  fbA = makeRT(rtW, rtH, false);
  fbB = makeRT(rtW, rtH, false);

  postScene = new THREE.Scene();
  postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  postGeo = new THREE.PlaneGeometry(2, 2);
  combineMat = new THREE.ShaderMaterial({
    vertexShader: POST_VERT, fragmentShader: COMBINE_FRAG,
    uniforms: {
      tScene: { value: null }, tPrev: { value: null },
      uDecay: { value: 0.8 }, uZoom: { value: 0.99 }, uRot: { value: 0.004 }, uTime: { value: 0 },
    },
    depthTest: false, depthWrite: false,
  });
  ditherMat = new THREE.ShaderMaterial({
    vertexShader: POST_VERT, fragmentShader: DITHER_FRAG,
    uniforms: { tFb: { value: null }, uCell: { value: 2 }, uGain: { value: 1.1 } },
    depthTest: false, depthWrite: false,
  });
  postQuad = new THREE.Mesh(postGeo, combineMat);
  postQuad.frustumCulled = false;
  postScene.add(postQuad);

  vizModeUnsub = store.on('vizModeChange', (data) => {
    if (!threeCanvas) return;
    threeCanvas.style.display = data === 'dither' ? 'block' : 'none';
  });
  initialized = true;
}

export function drawDither(_p: unknown, dt: number): void {
  if (!initialized) setup();
  if (!renderer || !scene || !camera || !sceneRT || !fbA || !fbB || !postScene || !postCam || !postQuad ||
      !combineMat || !ditherMat || !heroMat || !floorMat || !hero) return;

  resizeTargets();
  const cfg = store.config;
  const formT = cfg.ditherForm ?? 0.2;
  const cellT = cfg.ditherCell ?? 0.4;
  const warpT = cfg.ditherWarp ?? 0.6;
  const fbT = cfg.ditherFeedback ?? 0.5;
  if (formBucketOf(formT) !== formBucket) buildHero();

  time += dt * 0.016;
  const { amps } = getBandAverages(7);
  for (let i = 0; i < 7; i++) {
    ampSm[i] += ((amps[i] ?? 0) - ampSm[i]) * Math.min(1, 0.12 * dt);
    ampUniform[i] = ampSm[i];
  }

  const { state } = store;
  if (state.beatIntervalSec > 0 && state.isPlaying) {
    const adj = audioEngine.getPlaybackPosition() - state.beatOffset;
    const idx = adj >= 0 ? Math.floor(adj / state.beatIntervalSec) : -1;
    if (idx > lastBeatIndex) { lastBeatIndex = idx; beatKick = 1; orbitVel += 0.018; }
  }
  beatKick *= Math.pow(0.92, dt);
  orbitVel *= Math.pow(0.97, dt);

  const bass = (ampSm[0] + ampSm[1]) * 0.5;
  orbitAngle += (0.004 + bass * 0.006 + orbitVel) * dt;
  const dist = 10.5 + Math.sin(time * 0.21) * 2.2 - bass * 1.5 - (formBucket === 2 ? 0 : 0);
  const elev = 1.6 + Math.sin(time * 0.17) * 1.6;
  camera.position.set(Math.sin(orbitAngle) * dist, elev, Math.cos(orbitAngle) * dist);
  camera.lookAt(0, formBucket === 2 ? 0 : 0.2, 0);

  heroMat.uniforms.uTime.value = time;
  heroMat.uniforms.uWarp.value = 0.25 + warpT * 1.5 + beatKick * 0.25;
  const lightAng = time * 0.35;
  const L = heroMat.uniforms.uLightDir.value as THREE.Vector3;
  L.set(Math.cos(lightAng) * 1.2, 1.1, Math.sin(lightAng) * 1.2);
  heroMat.uniforms.uLight.value = 0.85 + beatKick * 0.3;
  floorMat.uniforms.uLightDir.value = L;
  floorMat.uniforms.uLight.value = heroMat.uniforms.uLight.value;
  floorMat.uniforms.uTime.value = time;

  // 1) scene → sceneRT
  renderer.setRenderTarget(sceneRT);
  renderer.render(scene, camera);

  // 2) feedback combine: sceneRT + prev(fbA) → fbB
  postQuad.material = combineMat;
  combineMat.uniforms.tScene.value = sceneRT.texture;
  combineMat.uniforms.tPrev.value = fbA.texture;
  combineMat.uniforms.uDecay.value = fbT * 0.93;
  combineMat.uniforms.uZoom.value = 1 - fbT * 0.025;
  combineMat.uniforms.uRot.value = 0.002 + fbT * 0.012 + orbitVel * 0.2;
  combineMat.uniforms.uTime.value = time;
  renderer.setRenderTarget(fbB);
  renderer.render(postScene, postCam);

  // 3) dither fbB → screen
  postQuad.material = ditherMat;
  ditherMat.uniforms.tFb.value = fbB.texture;
  ditherMat.uniforms.uCell.value = Math.round(1 + cellT * 4) * renderer.getPixelRatio();
  renderer.setRenderTarget(null);
  renderer.render(postScene, postCam);

  const t = fbA; fbA = fbB; fbB = t;
}

export function resetDither(): void {
  lastBeatIndex = -1;
  beatKick = 0;
  orbitVel = 0;
  ampSm.fill(0);
  if (!initialized || !renderer) return;
  for (const rt of [fbA, fbB]) {
    if (!rt) continue;
    renderer.setRenderTarget(rt);
    renderer.clear();
  }
  renderer.setRenderTarget(null);
}

export function disposeDither(): void {
  if (!initialized) return;
  vizModeUnsub?.();
  vizModeUnsub = null;
  heroGeo?.dispose();
  heroMat?.dispose();
  floorGeo?.dispose();
  floorMat?.dispose();
  postGeo?.dispose();
  combineMat?.dispose();
  ditherMat?.dispose();
  sceneRT?.dispose();
  fbA?.dispose();
  fbB?.dispose();
  renderer?.dispose();
  threeCanvas?.remove();
  threeCanvas = null; renderer = null; scene = null; camera = null;
  heroGeo = null; heroMat = null; hero = null; floorGeo = null; floorMat = null; floor = null;
  sceneRT = null; fbA = null; fbB = null;
  postScene = null; postCam = null; postQuad = null; postGeo = null; combineMat = null; ditherMat = null;
  formBucket = -1; rtW = 0; rtH = 0;
  time = 0; lastBeatIndex = -1; beatKick = 0; orbitAngle = 0; orbitVel = 0;
  ampSm.fill(0);
  initialized = false;
}
