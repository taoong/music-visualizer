/**
 * Visualization registry — single source of truth for dispatch, reset, dispose, and keyboard shortcuts.
 *
 * Importing directly from each viz file (not from ./index) avoids a circular dependency:
 *   index.ts → registry.ts → <viz>.ts is fine;
 *   registry.ts → index.ts → registry.ts would not be.
 */
import type { VizMode, InteractionEvent } from '../types';
import { drawSpikeCircle, resetSpikeCircle } from './circle';
import { drawSpectrum } from './spectrum';
import { drawTunnel } from './tunnel';
import { drawTetris, resetTetris } from './balls';
import { drawLasers, resetLasers } from './lasers';
import { drawText, resetText } from './text';
import { drawHighway, resetHighway } from './highway';
import { drawBinary, resetBinary } from './binary';
import { drawRippleTank, resetRippleTank } from './rippletank';
import { drawCymatics, resetCymatics } from './cymatics';
import { drawAttractor, resetAttractor } from './attractor';
import { drawStringart, resetStringart } from './stringart';
import { drawConstellation, resetConstellation } from './constellation';
import { drawWaterfall, resetWaterfall } from './waterfall';
import { drawMarbling, resetMarbling } from './marbling';
import { drawTruchet, resetTruchet } from './truchet';
import { drawTopography, resetTopography } from './topography';
import { drawGrowth, resetGrowth } from './growth';
import { drawPixelsort, resetPixelsort } from './pixelsort';
import { drawEchoes, resetEchoes } from './echoes';
import { drawGeodesic, resetGeodesic } from './geodesic';
import { drawRibbons, resetRibbons } from './ribbons';
import { drawInfinityNet, resetInfinityNet } from './infinitynet';
import { drawArabesque, resetArabesque } from './arabesque';
import { drawEpicycles, resetEpicycles } from './epicycles';
import { drawMurmuration, resetMurmuration } from './murmuration';
import { drawKnots, resetKnots } from './knots';
import { drawPenrose, resetPenrose } from './penrose';
import { drawFlame, resetFlame } from './flame';
import { drawDisorders, resetDisorders } from './disorders';
import { drawBlackWave, resetBlackWave } from './blackwave';
import { drawOrigami, resetOrigami } from './origami';
import { drawLightField, resetLightField } from './lightfield';
import { drawBrush, resetBrush } from './brush';
import { drawAurora, resetAurora } from './aurora';
import { drawGlitch, resetGlitch } from './glitch';
import { drawWarp, resetWarp } from './warp';
import { drawVortex, resetVortex } from './vortex';
import { drawLumia, resetLumia } from './lumia';
import { drawWoodMirror, resetWoodMirror } from './woodmirror';
import { drawMoire, resetMoire } from './moire';
import { drawNoctiluca, resetNoctiluca } from './noctiluca';
import { drawTesseract, resetTesseract } from './tesseract';
import { drawSupershapes, resetSupershapes } from './supershapes';
import { drawCorridor, resetCorridor } from './corridor';
import { drawRiemann, resetRiemann } from './riemann';
import { drawGlyphs, resetGlyphs } from './glyphs';
import { drawPrism, resetPrism } from './prism';
import { drawCloth, resetCloth } from './cloth';
import { drawVeil, resetVeil } from './veil';
import { drawSuminagashi, resetSuminagashi } from './suminagashi';
import { drawIsometric, resetIsometric } from './isometric';
import { drawPursuit, resetPursuit } from './pursuit';
import { drawArboreal, resetArboreal } from './arboreal';
import { drawEtching, resetEtching } from './etching';
import { drawKintsugi, resetKintsugi } from './kintsugi';
import { drawKlimt, resetKlimt } from './klimt';
import { drawRosette, resetRosette } from './rosette';
import { drawFeedbackLoop, resetFeedbackLoop } from './feedbackloop';
import { drawKandinsky, resetKandinsky } from './kandinsky';
import { drawCobweb, resetCobweb } from './cobweb';
import { drawFrost, resetFrost } from './frost';
import { drawBoogie, resetBoogie } from './boogie';
import { drawPatchwork, resetPatchwork } from './patchwork';
import { drawRisograph, resetRisograph } from './risograph';
import { drawLensflare, resetLensflare } from './lensflare';
import { drawRadiolaria, resetRadiolaria } from './radiolaria';
import { drawStitch, resetStitch } from './stitch';
import { drawMagnetosphere, resetMagnetosphere } from './magnetosphere';
import { drawSubstrate, resetSubstrate } from './substrate';
import { drawFerrofluid, resetFerrofluid } from './ferrofluid';
import { drawCataract, resetCataract } from './cataract';
import { drawHomage, resetHomage } from './homage';
import { drawTracery, resetTracery } from './tracery';
import { drawProtractor, resetProtractor } from './protractor';
import { drawPhyllotaxis, resetPhyllotaxis } from './phyllotaxis';
import { drawAether, resetAether } from './aether';
import { drawChromatic, resetChromatic } from './chromatic';
import { drawParticlelife, resetParticlelife } from './particlelife';
import { drawTableau, resetTableau } from './tableau';
import { drawRorschach, resetRorschach } from './rorschach';
import { drawPollock, resetPollock } from './pollock';
import { drawJulia, resetJulia } from './julia';
import { drawLangton, resetLangton } from './langton';
import { drawAnemone, resetAnemone } from './anemone';
import { drawMeander, resetMeander } from './meander';
import { drawAggregation, resetAggregation } from './aggregation';
import { drawHopf, resetHopf } from './hopf';
import { drawReticulae, resetReticulae } from './reticulae';
import { drawGridwarp, resetGridwarp } from './gridwarp';
import { interactRippleTank } from './rippletank';
import { interactConstellation } from './constellation';
import { interactMarbling } from './marbling';
import { interactTetris } from './balls';
import { interactLasers } from './lasers';
import { interactText } from './text';
import { interactHighway } from './highway';

/**
 * Wraps a dynamically-imported visualization so Three.js is only loaded when
 * the user actually switches to that mode, keeping it out of the main bundle.
 */
function lazyViz(
  loader: () => Promise<{ draw: (p: P5Instance, dt: number) => void; reset?: () => void; dispose?: () => void }>,
  key: string,
  label: string,
): VizEntry {
  type Mod = Awaited<ReturnType<typeof loader>>;
  let mod: Mod | null = null;
  let pending = false;

  function ensureLoaded() {
    if (!mod && !pending) {
      pending = true;
      loader().then(m => { mod = m; pending = false; }).catch(console.error);
    }
  }

  return {
    key,
    label,
    draw:    (p, dt) => { ensureLoaded(); mod?.draw(p, dt); },
    reset:   ()      => { ensureLoaded(); mod?.reset?.(); },
    dispose: ()      => mod?.dispose?.(),
  };
}

export type VizEntry = {
  draw: (p: P5Instance, dt: number) => void;
  reset?: () => void;
  dispose?: () => void;
  /** Called when interactive mode is active and the user taps/drags/presses a key on the canvas. */
  interact?: (event: InteractionEvent) => void;
  /** Keyboard shortcut character (single key). */
  key: string;
  label: string;
};

export const VIZ_REGISTRY: Record<VizMode, VizEntry> = {
  circle:        { draw: drawSpikeCircle,   reset: resetSpikeCircle,   key: '1',  label: 'Circle' },
  spectrum:      { draw: drawSpectrum,                                  key: '2',  label: 'Spectrum' },
  tunnel:        { draw: drawTunnel,                                    key: '3',  label: 'Tunnel' },
  tetris:        { draw: drawTetris,         reset: resetTetris,        key: '4',  label: 'Tetris',       interact: interactTetris },
  lasers:        { draw: drawLasers,         reset: resetLasers,        key: '5',  label: 'Lasers',       interact: (e) => interactLasers(e, window.p5Instance) },
  text:          { draw: drawText,           reset: resetText,          key: '6',  label: 'Text',         interact: interactText },
  highway:       { draw: drawHighway,        reset: resetHighway,       key: '7',  label: 'Highway',      interact: interactHighway },
  neon:          lazyViz(async () => { const { drawNeon: draw, resetNeon: reset, disposeNeon: dispose } = await import('./neon'); return { draw, reset, dispose }; }, 'n', 'Neon Grid'),
  sculpture:     lazyViz(async () => { const { drawSculpture: draw, resetSculpture: reset, disposeSculpture: dispose } = await import('./sculpture'); return { draw, reset, dispose }; }, 'u', 'Sculpture'),
  binary:        { draw: drawBinary,         reset: resetBinary,        key: 'b',  label: 'Binary' },
  rippletank:    { draw: drawRippleTank,     reset: resetRippleTank,    key: 'w',  label: 'Ripple Tank',  interact: interactRippleTank },
  cymatics:      { draw: drawCymatics,       reset: resetCymatics,      key: 'y',  label: 'Cymatics' },
  attractor:     { draw: drawAttractor,      reset: resetAttractor,     key: 'j',  label: 'Attractor' },
  stringart:     { draw: drawStringart,      reset: resetStringart,     key: 'v',  label: 'String Art' },
  constellation: { draw: drawConstellation,  reset: resetConstellation, key: 'o',  label: 'Constellation', interact: (e) => interactConstellation(e, window.p5Instance) },
  waterfall:     { draw: drawWaterfall,      reset: resetWaterfall,     key: 'e',  label: 'Waterfall' },
  marbling:      { draw: drawMarbling,       reset: resetMarbling,      key: ';',  label: 'Marbling',     interact: interactMarbling },
  truchet:       { draw: drawTruchet,        reset: resetTruchet,       key: '\\', label: 'Truchet' },
  topography:    { draw: drawTopography,     reset: resetTopography,    key: '-',  label: 'Topography' },
  growth:        { draw: drawGrowth,         reset: resetGrowth,        key: '~',  label: 'Growth' },
  pixelsort:     { draw: drawPixelsort,      reset: resetPixelsort,     key: '@',  label: 'Pixel Sort' },
  echoes:        { draw: drawEchoes,         reset: resetEchoes,        key: '#',  label: 'Echoes' },
  geodesic:      { draw: drawGeodesic,       reset: resetGeodesic,      key: '^',  label: 'Geodesic' },
  ribbons:       { draw: drawRibbons,        reset: resetRibbons,       key: '&',  label: 'Ribbons' },
  infinitynet:   { draw: drawInfinityNet,    reset: resetInfinityNet,   key: '*',  label: 'Infinity Net' },
  arabesque:     { draw: drawArabesque,      reset: resetArabesque,     key: '!',  label: 'Arabesque' },
  murmuration:   { draw: drawMurmuration,    reset: resetMurmuration,   key: '|',  label: 'Murmuration' },
  epicycles:     { draw: drawEpicycles,      reset: resetEpicycles,     key: '>',  label: 'Epicycles' },
  knots:         { draw: drawKnots,          reset: resetKnots,         key: 'n',  label: 'Knot' },
  penrose:       { draw: drawPenrose,        reset: resetPenrose,       key: 'p',  label: 'Penrose' },
  flame:         { draw: drawFlame,          reset: resetFlame,         key: 'l',  label: 'Fractal Flame' },
  disorders:     { draw: drawDisorders,      reset: resetDisorders,     key: 'k',  label: 'Disorders' },
  blackwave:     { draw: drawBlackWave,      reset: resetBlackWave,     key: 'q',  label: 'Black Wave' },
  origami:       { draw: drawOrigami,        reset: resetOrigami,       key: 't',  label: 'Origami' },
  lightfield:    { draw: drawLightField,     reset: resetLightField,    key: 'x',  label: 'Light Field' },
  brush:         { draw: drawBrush,          reset: resetBrush,         key: 'd',  label: 'Brush' },
  aurora:        { draw: drawAurora,         reset: resetAurora,        key: 'a',  label: 'Aurora' },
  glitch:        { draw: drawGlitch,         reset: resetGlitch,        key: 'c',  label: 'Glitch' },
  warp:          { draw: drawWarp,           reset: resetWarp,          key: '}',  label: 'Warp' },
  vortex:        { draw: drawVortex,         reset: resetVortex,        key: 'u',  label: 'Vortex' },
  lumia:         { draw: drawLumia,          reset: resetLumia,         key: ']',  label: 'Lumia' },
  woodmirror:    { draw: drawWoodMirror,     reset: resetWoodMirror,    key: '%',  label: 'Wood Mirror' },
  moire:         { draw: drawMoire,          reset: resetMoire,         key: 'f',  label: 'Moiré' },
  noctiluca:     { draw: drawNoctiluca,      reset: resetNoctiluca,     key: ':',  label: 'Noctiluca' },
  tesseract:     { draw: drawTesseract,      reset: resetTesseract,     key: 'T',  label: 'Tesseract' },
  supershapes:   { draw: drawSupershapes,    reset: resetSupershapes,   key: 'V',  label: 'Super Forms' },
  corridor:      { draw: drawCorridor,       reset: resetCorridor,      key: 'Q',  label: 'Corridor' },
  riemann:       { draw: drawRiemann,        reset: resetRiemann,       key: 'Y',  label: 'Riemann Sphere' },
  glyphs:        { draw: drawGlyphs,         reset: resetGlyphs,        key: 'g',  label: 'Glyphs' },
  prism:         { draw: drawPrism,         reset: resetPrism,         key: 'P',  label: 'Prism' },
  cloth:         { draw: drawCloth,         reset: resetCloth,         key: 'W',  label: 'Tapestry' },
  veil:          { draw: drawVeil,          reset: resetVeil,          key: 'D',  label: 'Veil' },
  suminagashi:   { draw: drawSuminagashi,   reset: resetSuminagashi,   key: 'U',  label: 'Suminagashi' },
  isometric:     { draw: drawIsometric,    reset: resetIsometric,     key: '8',  label: 'Isometric City' },
  pursuit:       { draw: drawPursuit,      reset: resetPursuit,       key: 'H',  label: 'Pursuit' },
  arboreal:      { draw: drawArboreal,     reset: resetArboreal,      key: 'A',  label: 'Arboreal' },
  etching:       { draw: drawEtching,      reset: resetEtching,       key: 'i',  label: 'Etching' },
  kintsugi:      { draw: drawKintsugi,     reset: resetKintsugi,      key: 'K',  label: 'Kintsugi' },
  klimt:         { draw: drawKlimt,        reset: resetKlimt,         key: 'B',  label: 'Klimt' },
  rosette:       { draw: drawRosette,      reset: resetRosette,       key: 'J',  label: 'Rosette' },
  feedbackloop:  { draw: drawFeedbackLoop, reset: resetFeedbackLoop,  key: '<',  label: 'Feedback' },
  kandinsky:     { draw: drawKandinsky,    reset: resetKandinsky,     key: 'C',  label: 'Kandinsky' },
  cobweb:        { draw: drawCobweb,       reset: resetCobweb,        key: 'E',  label: 'Cobweb' },
  frost:         { draw: drawFrost,        reset: resetFrost,         key: 'L',  label: 'Frost' },
  boogie:        { draw: drawBoogie,       reset: resetBoogie,        key: 'M',  label: 'Boogie Woogie' },
  patchwork:     { draw: drawPatchwork,    reset: resetPatchwork,     key: 'N',  label: 'Patchwork' },
  risograph:     { draw: drawRisograph,   reset: resetRisograph,     key: 'G',  label: 'Risograph' },
  lensflare:     { draw: drawLensflare,   reset: resetLensflare,     key: 'F',  label: 'Lens Flare' },
  radiolaria:    { draw: drawRadiolaria,  reset: resetRadiolaria,    key: 'R',  label: 'Radiolaria' },
  stitch:        { draw: drawStitch,      reset: resetStitch,         key: 'O',  label: 'Stitch' },
  magnetosphere: { draw: drawMagnetosphere, reset: resetMagnetosphere, key: 'X',  label: 'Magnetosphere' },
  substrate:     { draw: drawSubstrate,   reset: resetSubstrate,      key: 'S',  label: 'Substrate' },
  ferrofluid:    { draw: drawFerrofluid,  reset: resetFerrofluid,     key: 'Z',  label: 'Ferrofluid' },
  cataract:      { draw: drawCataract,    reset: resetCataract,        key: '`',  label: 'Cataract' },
  homage:        { draw: drawHomage,      reset: resetHomage,          key: 'I',  label: 'Homage' },
  tracery:       { draw: drawTracery,     reset: resetTracery,          key: '(',  label: 'Tracery' },
  protractor:    { draw: drawProtractor,  reset: resetProtractor,       key: '_',  label: 'Protractor' },
  phyllotaxis:   { draw: drawPhyllotaxis, reset: resetPhyllotaxis,      key: '+',  label: 'Phyllotaxis' },
  aether:        { draw: drawAether,      reset: resetAether,            key: ')',  label: 'Aether' },
  chromatic:     { draw: drawChromatic,  reset: resetChromatic,         key: '{',  label: 'Chromatic' },
  particlelife:  { draw: drawParticlelife, reset: resetParticlelife,    key: "'",  label: 'Particle Life' },
  tableau:       { draw: drawTableau,      reset: resetTableau,          key: '"',  label: 'Tableau' },
  rorschach:     { draw: drawRorschach,    reset: resetRorschach,        key: 'Tab', label: 'Rorschach' },
  pollock:       { draw: drawPollock,      reset: resetPollock,           key: '2',   label: 'Pollock' },
  julia:         { draw: drawJulia,        reset: resetJulia,             key: 'F2',  label: 'Julia' },
  langton:       { draw: drawLangton,      reset: resetLangton,           key: 'F3',  label: "Langton's Ant" },
  anemone:       { draw: drawAnemone,     reset: resetAnemone,            key: 'F4',  label: 'Anemone' },
  meander:       { draw: drawMeander,       reset: resetMeander,       key: 'F5',  label: 'Meander' },
  aggregation:   { draw: drawAggregation,   reset: resetAggregation,   key: 'F6',  label: 'Aggregation' },
  hopf:          { draw: drawHopf,          reset: resetHopf,          key: 'F7',  label: 'Hopf Fibers' },
  reticulae:     { draw: drawReticulae,    reset: resetReticulae,     key: 'F8',  label: 'Reticulae' },
  solidlight:       lazyViz(async () => { const { drawSolidLight: draw, resetSolidLight: reset, disposeSolidLight: dispose } = await import('./solidlight'); return { draw, reset, dispose }; }, 'F9', 'Solid Light'),
  crystaluniverse:  lazyViz(async () => { const { drawCrystalUniverse: draw, resetCrystalUniverse: reset, disposeCrystalUniverse: dispose } = await import('./crystaluniverse'); return { draw, reset, dispose }; }, 'F10', 'Crystal Universe'),
  skyspace:         lazyViz(async () => { const { drawSkyspace: draw, resetSkyspace: reset, disposeSkyspace: dispose } = await import('./skyspace'); return { draw, reset, dispose }; }, 'F11', 'Skyspace'),
  torusknot:        lazyViz(async () => { const { drawTorusKnot: draw, resetTorusKnot: reset, disposeTorusKnot: dispose } = await import('./torusknot'); return { draw, reset, dispose }; }, 'F12', 'Torus Knot'),
  cloister:         lazyViz(async () => { const { drawCloister: draw, resetCloister: reset, disposeCloister: dispose } = await import('./cloister'); return { draw, reset, dispose }; }, 'F1', 'Cloister'),
  melt:             lazyViz(async () => { const { drawMelt: draw, resetMelt: reset, disposeMelt: dispose } = await import('./melt'); return { draw, reset, dispose }; }, ']', 'Melt'),
  shard:            lazyViz(async () => { const { drawShard: draw, resetShard: reset, disposeShard: dispose } = await import('./shard'); return { draw, reset, dispose }; }, 'F13', 'Shard'),
  stelae:           lazyViz(async () => { const { drawStelae: draw, resetStelae: reset, disposeStelae: dispose } = await import('./stelae'); return { draw, reset, dispose }; }, 'F14', 'Stelae'),
  orrery:           lazyViz(async () => { const { drawOrrery: draw, resetOrrery: reset, disposeOrrery: dispose } = await import('./orrery'); return { draw, reset, dispose }; }, 'F15', 'Orrery'),
  kinetic:          lazyViz(async () => { const { drawKinetic: draw, resetKinetic: reset, disposeKinetic: dispose } = await import('./kinetic'); return { draw, reset, dispose }; }, 'F16', 'Kinetic'),
  braid:            lazyViz(async () => { const { drawBraid: draw, resetBraid: reset, disposeBraid: dispose } = await import('./braid'); return { draw, reset, dispose }; }, '4', 'Braid'),
  vessels:          lazyViz(async () => { const { drawVessels: draw, resetVessels: reset, disposeVessels: dispose } = await import('./vessels'); return { draw, reset, dispose }; }, 'F17', 'Vessels'),
  massless:         lazyViz(async () => { const { drawMassless: draw, resetMassless: reset, disposeMassless: dispose } = await import('./massless'); return { draw, reset, dispose }; }, 'F18', 'Massless Suns'),
  gossamer:         lazyViz(async () => { const { drawGossamer: draw, resetGossamer: reset, disposeGossamer: dispose } = await import('./gossamer'); return { draw, reset, dispose }; }, 'F19', 'Gossamer'),
  dome:             lazyViz(async () => { const { drawDome: draw, resetDome: reset, disposeDome: dispose } = await import('./dome'); return { draw, reset, dispose }; }, 'F20', 'Dome'),
  torque:           lazyViz(async () => { const { drawTorque: draw, resetTorque: reset, disposeTorque: dispose } = await import('./torque'); return { draw, reset, dispose }; }, 'F21', 'Torque'),
  tomography:       lazyViz(async () => { const { drawTomography: draw, resetTomography: reset, disposeTomography: dispose } = await import('./tomography'); return { draw, reset, dispose }; }, 'F22', 'Tomography'),
  gyroid:           lazyViz(async () => { const { drawGyroid: draw, resetGyroid: reset, disposeGyroid: dispose } = await import('./gyroid'); return { draw, reset, dispose }; }, 'F23', 'Gyroid'),
  descent:          lazyViz(async () => { const { drawDescent: draw, resetDescent: reset, disposeDescent: dispose } = await import('./descent'); return { draw, reset, dispose }; }, 'F24', 'Descent'),
  drift:            lazyViz(async () => { const { drawDrift: draw, resetDrift: reset, disposeDrift: dispose } = await import('./drift'); return { draw, reset, dispose }; }, 'F25', 'Drift'),
  gridwarp:         { draw: drawGridwarp,     reset: resetGridwarp,      key: 'F9', label: 'Grid Warp' },
  heliograph:       lazyViz(async () => { const { drawHeliograph: draw, resetHeliograph: reset, disposeHeliograph: dispose } = await import('./heliograph'); return { draw, reset, dispose }; }, 'F26', 'Heliograph'),
  tidal:            lazyViz(async () => { const { drawTidal: draw, resetTidal: reset, disposeTidal: dispose } = await import('./tidal'); return { draw, reset, dispose }; }, 'F27', 'Tidal'),
  specter:          lazyViz(async () => { const { drawSpecter: draw, resetSpecter: reset, disposeSpecter: dispose } = await import('./specter'); return { draw, reset, dispose }; }, 'F28', 'Specter'),
  flux:             lazyViz(async () => { const { drawFlux: draw, resetFlux: reset, disposeFlux: dispose } = await import('./flux'); return { draw, reset, dispose }; }, 'F29', 'Flux'),
  oscillograph:     lazyViz(async () => { const { drawOscillograph: draw, resetOscillograph: reset, disposeOscillograph: dispose } = await import('./oscillograph'); return { draw, reset, dispose }; }, 'F30', 'Oscillograph'),
  strata:           lazyViz(async () => { const { drawStrata: draw, resetStrata: reset, disposeStrata: dispose } = await import('./strata'); return { draw, reset, dispose }; }, 'F31', 'Strata'),
  sonambient:       lazyViz(async () => { const { drawSonambient: draw, resetSonambient: reset, disposeSonambient: dispose } = await import('./sonambient'); return { draw, reset, dispose }; }, 'F32', 'Sonambient'),
  aperture:         lazyViz(async () => { const { drawAperture: draw, resetAperture: reset, disposeAperture: dispose } = await import('./aperture'); return { draw, reset, dispose }; }, 'F33', 'Aperture'),
  nimbus:           lazyViz(async () => { const { drawNimbus: draw, resetNimbus: reset, disposeNimbus: dispose } = await import('./nimbus'); return { draw, reset, dispose }; }, 'F34', 'Nimbus'),
  relay:            lazyViz(async () => { const { drawRelay: draw, resetRelay: reset, disposeRelay: dispose } = await import('./relay'); return { draw, reset, dispose }; }, 'F35', 'Relay'),
  reeds:            lazyViz(async () => { const { drawReeds: draw, resetReeds: reset, disposeReeds: dispose } = await import('./reeds'); return { draw, reset, dispose }; }, 'F36', 'Reeds'),
  chronicle:        lazyViz(async () => { const { drawChronicle: draw, resetChronicle: reset, disposeChronicle: dispose } = await import('./chronicle'); return { draw, reset, dispose }; }, 'F37', 'Chronicle'),
  filaments:        lazyViz(async () => { const { drawFilaments: draw, resetFilaments: reset, disposeFilaments: dispose } = await import('./filaments'); return { draw, reset, dispose }; }, 'F38', 'Filaments'),
  stringer:         lazyViz(async () => { const { drawStringer: draw, resetStringer: reset, disposeStringer: dispose } = await import('./stringer'); return { draw, reset, dispose }; }, 'F39', 'Stringer'),
  lamina:           lazyViz(async () => { const { drawLamina: draw, resetLamina: reset, disposeLamina: dispose } = await import('./lamina'); return { draw, reset, dispose }; }, 'F40', 'Lamina'),
  dispersion:       lazyViz(async () => { const { drawDispersion: draw, resetDispersion: reset, disposeDispersion: dispose } = await import('./dispersion'); return { draw, reset, dispose }; }, 'F41', 'Dispersion'),
  foam:             lazyViz(async () => { const { drawFoam: draw, resetFoam: reset, disposeFoam: dispose } = await import('./foam'); return { draw, reset, dispose }; }, 'F42', 'Foam'),
  dune:             lazyViz(async () => { const { drawDune: draw, resetDune: reset, disposeDune: dispose } = await import('./dune'); return { draw, reset, dispose }; }, 'F43', 'Dune'),
  spire:            lazyViz(async () => { const { drawSpire: draw, resetSpire: reset, disposeSpire: dispose } = await import('./spire'); return { draw, reset, dispose }; }, 'F44', 'Spire'),
  membrane:         lazyViz(async () => { const { drawMembrane: draw, resetMembrane: reset, disposeMembrane: dispose } = await import('./membrane'); return { draw, reset, dispose }; }, 'F45', 'Membrane'),
  cinder:           lazyViz(async () => { const { drawCinder: draw, resetCinder: reset, disposeCinder: dispose } = await import('./cinder'); return { draw, reset, dispose }; }, 'F46', 'Cinder'),
  platter:          lazyViz(async () => { const { drawPlatter: draw, resetPlatter: reset, disposePlatter: dispose } = await import('./platter'); return { draw, reset, dispose }; }, 'F47', 'Platter'),
  typograph:        lazyViz(async () => { const { drawTypograph: draw, resetTypograph: reset, disposeTypograph: dispose } = await import('./typograph'); return { draw, reset, dispose }; }, 'F48', 'Typograph'),
  tape:             lazyViz(async () => { const { drawTape: draw, resetTape: reset, disposeTape: dispose } = await import('./tape'); return { draw, reset, dispose }; }, 'F49', 'Tape'),
  lattice:          lazyViz(async () => { const { drawLattice: draw, resetLattice: reset, disposeLattice: dispose } = await import('./lattice'); return { draw, reset, dispose }; }, 'F50', 'Lattice'),
  loom:             lazyViz(async () => { const { drawLoom: draw, resetLoom: reset, disposeLoom: dispose } = await import('./loom'); return { draw, reset, dispose }; }, 'F51', 'Loom'),
  penumbra:         lazyViz(async () => { const { drawPenumbra: draw, resetPenumbra: reset, disposePenumbra: dispose } = await import('./penumbra'); return { draw, reset, dispose }; }, 'F52', 'Penumbra'),
  confluence:       lazyViz(async () => { const { drawConfluence: draw, resetConfluence: reset, disposeConfluence: dispose } = await import('./confluence'); return { draw, reset, dispose }; }, 'F53', 'Confluence'),
  scanfield:        lazyViz(async () => { const { drawScanfield: draw, resetScanfield: reset, disposeScanfield: dispose } = await import('./scanfield'); return { draw, reset, dispose }; }, 'F54', 'Scanfield'),
  fieldlines:       lazyViz(async () => { const { drawFieldlines: draw, resetFieldlines: reset, disposeFieldlines: dispose } = await import('./fieldlines'); return { draw, reset, dispose }; }, 'F55', 'Field Lines'),
  lamella:          lazyViz(async () => { const { drawLamella: draw, resetLamella: reset, disposeLamella: dispose } = await import('./lamella'); return { draw, reset, dispose }; }, 'F56', 'Lamella'),
  grotto:           lazyViz(async () => { const { drawGrotto: draw, resetGrotto: reset, disposeGrotto: dispose } = await import('./grotto'); return { draw, reset, dispose }; }, 'F57', 'Grotto'),
  folio:            lazyViz(async () => { const { drawFolio: draw, resetFolio: reset, disposeFolio: dispose } = await import('./folio'); return { draw, reset, dispose }; }, 'F58', 'Folio'),
  worm:             lazyViz(async () => { const { drawWorm: draw, resetWorm: reset, disposeWorm: dispose } = await import('./worm'); return { draw, reset, dispose }; }, 'F59', 'Worm'),
  shimmer:          lazyViz(async () => { const { drawShimmer: draw, resetShimmer: reset, disposeShimmer: dispose } = await import('./shimmer'); return { draw, reset, dispose }; }, 'F60', 'Shimmer'),
  thermal:          lazyViz(async () => { const { drawThermal: draw, resetThermal: reset, disposeThermal: dispose } = await import('./thermal'); return { draw, reset, dispose }; }, 'F61', 'Thermal'),
  chrome:           lazyViz(async () => { const { drawChrome: draw, resetChrome: reset, disposeChrome: dispose } = await import('./chrome'); return { draw, reset, dispose }; }, 'F62', 'Chrome'),
  incision:         lazyViz(async () => { const { drawIncision: draw, resetIncision: reset, disposeIncision: dispose } = await import('./incision'); return { draw, reset, dispose }; }, 'F63', 'Incision'),
  harmonic:         lazyViz(async () => { const { drawHarmonic: draw, resetHarmonic: reset, disposeHarmonic: dispose } = await import('./harmonic'); return { draw, reset, dispose }; }, 'F64', 'Harmonic'),
  stacks:           lazyViz(async () => { const { drawStacks: draw, resetStacks: reset, disposeStacks: dispose } = await import('./stacks'); return { draw, reset, dispose }; }, 'F65', 'Stacks'),
  plexus:           lazyViz(async () => { const { drawPlexus: draw, resetPlexus: reset, disposePlexus: dispose } = await import('./plexus'); return { draw, reset, dispose }; }, 'F66', 'Plexus'),
  loop:             lazyViz(async () => { const { drawLoop: draw, resetLoop: reset, disposeLoop: dispose } = await import('./loop'); return { draw, reset, dispose }; }, '9', 'Loop'),
  infinitum:        lazyViz(async () => { const { drawInfinitum: draw, resetInfinitum: reset, disposeInfinitum: dispose } = await import('./infinitum'); return { draw, reset, dispose }; }, 'F67', 'Infinitum'),
  pelagic:          lazyViz(async () => { const { drawPelagic: draw, resetPelagic: reset, disposePelagic: dispose } = await import('./pelagic'); return { draw, reset, dispose }; }, 'F68', 'Pelagic'),
  chime:            lazyViz(async () => { const { drawChime: draw, resetChime: reset, disposeChime: dispose } = await import('./chime'); return { draw, reset, dispose }; }, 'F69', 'Chime'),
  bismuth:          lazyViz(async () => { const { drawBismuth: draw, resetBismuth: reset, disposeBismuth: dispose } = await import('./bismuth'); return { draw, reset, dispose }; }, 'F70', 'Bismuth'),
  scales:           lazyViz(async () => { const { drawScales: draw, resetScales: reset, disposeScales: dispose } = await import('./scales'); return { draw, reset, dispose }; }, 'F71', 'Scales'),
  tesserae:         lazyViz(async () => { const { drawTesserae: draw, resetTesserae: reset, disposeTesserae: dispose } = await import('./tesserae'); return { draw, reset, dispose }; }, 'F72', 'Tesserae'),
  impasto:          lazyViz(async () => { const { drawImpasto: draw, resetImpasto: reset, disposeImpasto: dispose } = await import('./impasto'); return { draw, reset, dispose }; }, 'F73', 'Impasto'),
  anamorphic:       lazyViz(async () => { const { drawAnamorphic: draw, resetAnamorphic: reset, disposeAnamorphic: dispose } = await import('./anamorphic'); return { draw, reset, dispose }; }, '0', 'Anamorphic'),
  zoetrope:         lazyViz(async () => { const { drawZoetrope: draw, resetZoetrope: reset, disposeZoetrope: dispose } = await import('./zoetrope'); return { draw, reset, dispose }; }, 'F74', 'Zoetrope'),
  turing:           lazyViz(async () => { const { drawTuring: draw, resetTuring: reset, disposeTuring: dispose } = await import('./turing'); return { draw, reset, dispose }; }, 'F75', 'Turing'),
  mirrorcube:       lazyViz(async () => { const { drawMirrorCube: draw, resetMirrorCube: reset, disposeMirrorCube: dispose } = await import('./mirrorcube'); return { draw, reset, dispose }; }, 'F76', 'Mirror Room'),
  morphe:           lazyViz(async () => { const { drawMorphe: draw, resetMorphe: reset, disposeMorphe: dispose } = await import('./morphe'); return { draw, reset, dispose }; }, 'F77', 'Morphe'),
  corona:           lazyViz(async () => { const { drawCorona: draw, resetCorona: reset, disposeCorona: dispose } = await import('./corona'); return { draw, reset, dispose }; }, 'F78', 'Corona'),
  basalt:           lazyViz(async () => { const { drawBasalt: draw, resetBasalt: reset, disposeBasalt: dispose } = await import('./basalt'); return { draw, reset, dispose }; }, 'F79', 'Basalt'),
  vane:             lazyViz(async () => { const { drawVane: draw, resetVane: reset, disposeVane: dispose } = await import('./vane'); return { draw, reset, dispose }; }, 'F80', 'Vane'),
  basrelief:        lazyViz(async () => { const { drawBasRelief: draw, resetBasRelief: reset, disposeBasRelief: dispose } = await import('./basrelief'); return { draw, reset, dispose }; }, 'F81', 'Bas-Relief'),
  meridians:        lazyViz(async () => { const { drawMeridians: draw, resetMeridians: reset, disposeMeridians: dispose } = await import('./meridians'); return { draw, reset, dispose }; }, 'F82', 'Meridians'),
  cairn:            lazyViz(async () => { const { drawCairn: draw, resetCairn: reset, disposeCairn: dispose } = await import('./cairn'); return { draw, reset, dispose }; }, 'F83', 'Cairn'),
  tensegrity:       lazyViz(async () => { const { drawTensegrity: draw, resetTensegrity: reset, disposeTensegrity: dispose } = await import('./tensegrity'); return { draw, reset, dispose }; }, 'F84', 'Tensegrity'),
  lucent:           lazyViz(async () => { const { drawLucent: draw, resetLucent: reset, disposeLucent: dispose } = await import('./lucent'); return { draw, reset, dispose }; }, 'F85', 'Lucent'),
  argent:           lazyViz(async () => { const { drawArgent: draw, resetArgent: reset, disposeArgent: dispose } = await import('./argent'); return { draw, reset, dispose }; }, 'F86', 'Argent'),
  thrown:           lazyViz(async () => { const { drawThrown: draw, resetThrown: reset, disposeThrown: dispose } = await import('./thrown'); return { draw, reset, dispose }; }, 'F87', 'Thrown'),
  tendril:          lazyViz(async () => { const { drawTendril: draw, resetTendril: reset, disposeTendril: dispose } = await import('./tendril'); return { draw, reset, dispose }; }, 'F88', 'Tendril'),
  veldt:            lazyViz(async () => { const { drawVeldt: draw, resetVeldt: reset, disposeVeldt: dispose } = await import('./veldt'); return { draw, reset, dispose }; }, 'F89', 'Veldt'),
  akari:            lazyViz(async () => { const { drawAkari: draw, resetAkari: reset, disposeAkari: dispose } = await import('./akari'); return { draw, reset, dispose }; }, 'F90', 'Akari'),
  foundry:          lazyViz(async () => { const { drawFoundry: draw, resetFoundry: reset, disposeFoundry: dispose } = await import('./foundry'); return { draw, reset, dispose }; }, 'z', 'Foundry'),
  heliostat:        lazyViz(async () => { const { drawHeliostat: draw, resetHeliostat: reset, disposeHeliostat: dispose } = await import('./heliostat'); return { draw, reset, dispose }; }, 'F91', 'Heliostat'),
  opal:             lazyViz(async () => { const { drawOpal: draw, resetOpal: reset, disposeOpal: dispose } = await import('./opal'); return { draw, reset, dispose }; }, 'F92', 'Opal'),
  datastream:       lazyViz(async () => { const { drawDatastream: draw, resetDatastream: reset, disposeDatastream: dispose } = await import('./datastream'); return { draw, reset, dispose }; }, 'F93', 'Datastream'),
  umbra:            lazyViz(async () => { const { drawUmbra: draw, resetUmbra: reset, disposeUmbra: dispose } = await import('./umbra'); return { draw, reset, dispose }; }, 'F94', 'Umbra'),
  canopy:           lazyViz(async () => { const { drawCanopy: draw, resetCanopy: reset, disposeCanopy: dispose } = await import('./canopy'); return { draw, reset, dispose }; }, 'F95', 'Canopy'),
  skein:            lazyViz(async () => { const { drawSkein: draw, resetSkein: reset, disposeSkein: dispose } = await import('./skein'); return { draw, reset, dispose }; }, 'F96', 'Skein'),
  flipdot:          lazyViz(async () => { const { drawFlipdot: draw, resetFlipdot: reset, disposeFlipdot: dispose } = await import('./flipdot'); return { draw, reset, dispose }; }, 'F97', 'Flipdot'),
  dither:           lazyViz(async () => { const { drawDither: draw, resetDither: reset, disposeDither: dispose } = await import('./dither'); return { draw, reset, dispose }; }, 'F98', 'Dither'),
  reliquary:        lazyViz(async () => { const { drawReliquary: draw, resetReliquary: reset, disposeReliquary: dispose } = await import('./reliquary'); return { draw, reset, dispose }; }, 'F99', 'Reliquary'),
  lidar:            lazyViz(async () => { const { drawLidar: draw, resetLidar: reset, disposeLidar: dispose } = await import('./lidar'); return { draw, reset, dispose }; }, 'F100', 'Lidar'),
  vessel:           lazyViz(async () => { const { drawVessel: draw, resetVessel: reset, disposeVessel: dispose } = await import('./vessel'); return { draw, reset, dispose }; }, 'F101', 'Vessel'),
  vault:            lazyViz(async () => { const { drawVault: draw, resetVault: reset, disposeVault: dispose } = await import('./vault'); return { draw, reset, dispose }; }, 'F102', 'Vault'),
  pleat:            lazyViz(async () => { const { drawPleat: draw, resetPleat: reset, disposePleat: dispose } = await import('./pleat'); return { draw, reset, dispose }; }, 'F103', 'Pleat'),
  endless:          lazyViz(async () => { const { drawEndless: draw, resetEndless: reset, disposeEndless: dispose } = await import('./endless'); return { draw, reset, dispose }; }, 'F104', 'Endless'),
};
