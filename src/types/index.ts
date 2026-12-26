/**
 * Core type definitions for Music Visualizer
 */

// Audio analysis modes
export type AnalysisMode = 'freq' | 'mic' | 'interactive';
export type VizMode = 'circle' | 'spectrum' | 'tunnel' | 'tetris' | 'lasers' | 'text' | 'highway' | 'neon' | 'sculpture' | 'binary' | 'rippletank' | 'cymatics' | 'attractor' | 'stringart' | 'constellation' | 'waterfall' | 'marbling' | 'truchet' | 'topography' | 'growth' | 'pixelsort' | 'echoes' | 'geodesic' | 'ribbons' | 'infinitynet' | 'arabesque' | 'murmuration' | 'epicycles' | 'knots' | 'penrose' | 'flame' | 'disorders' | 'blackwave' | 'origami' | 'lightfield' | 'brush' | 'aurora' | 'glitch' | 'warp' | 'vortex' | 'lumia' | 'woodmirror' | 'moire' | 'noctiluca' | 'tesseract' | 'supershapes' | 'corridor' | 'riemann' | 'glyphs' | 'prism' | 'cloth' | 'veil' | 'suminagashi' | 'isometric' | 'pursuit' | 'arboreal' | 'etching' | 'kintsugi' | 'klimt' | 'rosette' | 'feedbackloop' | 'kandinsky' | 'cobweb' | 'frost' | 'boogie' | 'patchwork' | 'risograph' | 'lensflare' | 'radiolaria' | 'stitch' | 'magnetosphere' | 'substrate' | 'ferrofluid' | 'cataract' | 'homage' | 'tracery' | 'protractor' | 'phyllotaxis' | 'aether' | 'chromatic' | 'particlelife' | 'tableau' | 'rorschach' | 'pollock' | 'julia' | 'langton' | 'anemone' | 'meander' | 'aggregation' | 'hopf' | 'reticulae' | 'solidlight' | 'crystaluniverse' | 'skyspace' | 'torusknot' | 'cloister' | 'melt' | 'shard' | 'stelae' | 'orrery' | 'kinetic' | 'braid' | 'vessels' | 'massless' | 'gossamer' | 'dome' | 'torque' | 'tomography' | 'gyroid' | 'descent' | 'drift' | 'gridwarp' | 'heliograph' | 'tidal' | 'specter' | 'flux' | 'oscillograph' | 'strata' | 'sonambient' | 'aperture' | 'nimbus' | 'relay' | 'reeds' | 'chronicle' | 'filaments' | 'stringer' | 'lamina' | 'dispersion' | 'foam' | 'dune' | 'spire' | 'membrane' | 'cinder' | 'platter' | 'typograph' | 'tape' | 'lattice' | 'loom' | 'penumbra' | 'confluence' | 'scanfield' | 'fieldlines' | 'lamella' | 'grotto' | 'folio' | 'worm' | 'shimmer' | 'thermal' | 'chrome' | 'incision' | 'harmonic' | 'stacks' | 'plexus' | 'loop' | 'infinitum' | 'pelagic' | 'chime' | 'bismuth' | 'scales' | 'tesserae' | 'impasto' | 'anamorphic' | 'zoetrope' | 'turing' | 'mirrorcube' | 'morphe' | 'corona' | 'basalt' | 'vane' | 'basrelief' | 'meridians' | 'cairn' | 'tensegrity' | 'lucent' | 'argent' | 'thrown' | 'tendril' | 'veldt' | 'akari' | 'foundry' | 'heliostat' | 'opal' | 'datastream' | 'umbra' | 'canopy' | 'skein' | 'flipdot' | 'dither' | 'reliquary' | 'lidar' | 'vessel' | 'vault' | 'pleat' | 'endless';

// Frequency band definitions
export interface FrequencyBand {
  name: string;
  loHz: number;
  hiHz: number;
  scale: number;
  sens: string;
  sliderId: string;
  attack: number;
  release: number;
  defaultSens: number;
}

// Octave definitions for tunnel visualization
export interface Octave {
  loHz: number;
  hiHz: number;
}

// Configuration object
export interface Config {
  // Freq mode sensitivities
  sensSub: number;
  sensBass: number;
  sensLowMid: number;
  sensMid: number;
  sensUpperMid: number;
  sensPresence: number;
  sensBrilliance: number;
  // Shared
  spikeScale: number;
  rotationSpeed: number;
  masterVolume: number;
  decayRate: number;
  intensity: number;
  beatDivision: number;
  // Highway-specific
  highwayCamFollow: number;
  highwayHorizon: number;
  highwayRoadWidth: number;
  highwayDaySpeed: number;
  // Sculpture-specific
  sculptureZoom: number;
  // Circle-specific
  circleImageRotation: number;
  // Rippletank-specific
  rippletankBeatFreq: number;
  rippletankWaterSpeed: number;
  rippletankBeatSurge: number;
  // Cymatics-specific
  cymaticsBeatFreq: number;
  cymaticsSandSize: number;
  cymaticsSandSpeed: number;
  // Attractor-specific
  attractorChaos: number;
  attractorTrailLength: number;
  // String Art-specific
  stringartPins: number;
  stringartMultiplier: number;
  stringartSpeed: number;
  // Constellation-specific
  constellationStarCount: number;
  constellationConnRange: number;
  constellationDriftSpeed: number;
  // Waterfall-specific
  waterfallScrollSpeed: number;
  waterfallGain: number;
  waterfallHue: number;
  // Marbling-specific
  marblingHue: number;
  marblingZoom: number;
  marblingSpeed: number;
  // Truchet-specific
  truchetGrid: number;
  truchetSpeed: number;
  truchetGlow: number;
  // Topography-specific
  topographyResolution: number;
  topographyLevels: number;
  topographySpeed: number;
  // Growth-specific
  growthSpeed: number;
  growthTension: number;
  growthRepulsion: number;
  // Pixel Sort-specific
  pixelsortThreshold: number;
  pixelsortSpan: number;
  pixelsortHue: number;
  // Echoes-specific
  echoesDepth: number;
  echoesTwist: number;
  echoesScale: number;
  // Geodesic-specific
  geodesicShells: number;
  geodesicSpin: number;
  geodesicGlow: number;
  // Ribbons-specific
  ribbonsCount: number;
  ribbonsWave: number;
  ribbonsShimmer: number;
  // Infinity Net-specific
  infinitynetScale: number;
  infinitynetBreathe: number;
  infinitynetPalette: number;
  // Arabesque-specific
  arabesqueSteps: number;
  arabesqueSpeed: number;
  arabesqueTrail: number;
  // Murmuration-specific
  murmuBirds: number;
  murmuCohesion: number;
  murmuTrail: number;
  // Epicycles-specific
  epicyclesCycles: number;
  epicyclesSpeed: number;
  epicyclesTrail: number;
  // Knot-specific
  knotsBeatFreq: number;
  knotsGlow: number;
  knotsSpeed: number;
  // Penrose-specific
  penroseDensity: number;
  penroseSpin: number;
  penroseGlow: number;
  // Fractal Flame-specific
  flameDensity: number;
  flameGlow: number;
  flameMutation: number;
  // Disorders-specific
  disordersGrid: number;
  disordersChaos: number;
  disordersInterrupt: number;
  // Black Wave-specific
  blackwaveDensity: number;
  blackwaveSwell: number;
  blackwaveHue: number;
  // Origami-specific
  origamiFold: number;
  origamiGrid: number;
  origamiWave: number;
  // Light Field-specific
  lightfieldGrid: number;
  lightfieldFlow: number;
  lightfieldGlow: number;
  // Brush-specific
  brushStrokes: number;
  brushWeight: number;
  brushTrail: number;
  // Aurora-specific
  auroraFlow: number;
  auroraLayers: number;
  auroraGlow: number;
  // Glitch-specific
  glitchDistort: number;
  glitchSplit: number;
  glitchNoise: number;
  // Warp-specific
  warpSpeed: number;
  warpDensity: number;
  warpTrail: number;
  // Vortex-specific
  vortexArms: number;
  vortexTwist: number;
  vortexSpeed: number;
  // Lumia-specific
  lumiaForms: number;
  lumiaDrift: number;
  lumiaGlow: number;
  // WoodMirror-specific
  woodmirrorDensity: number;
  woodmirrorDepth: number;
  woodmirrorSpeed: number;
  // Moire-specific
  moireRings: number;
  moireInterference: number;
  moireContrast: number;
  // Noctiluca-specific
  noctilucaDrift: number;
  noctilucaBloom: number;
  noctilucaWake: number;
  // Tesseract-specific
  tesseractLayers: number;
  tesseractSpin: number;
  tesseractGlow: number;
  // Super Forms-specific
  supershapesSymmetry: number;
  supershapesMorph:    number;
  supershapesGlow:     number;
  // Corridor-specific
  corridorSpeed:   number;
  corridorDepth:   number;
  corridorPalette: number;
  // Riemann Sphere-specific
  riemannSpin: number;
  riemannTilt: number;
  riemannGlow: number;
  // Glyphs-specific
  glyphsDensity: number;
  glyphsScale: number;
  glyphsDrift: number;
  // Prism-specific
  prismFilm: number;
  prismFlow: number;
  prismShimmer: number;
  // Cloth/Tapestry-specific
  clothDrape: number;
  clothRipple: number;
  clothShimmer: number;
  // Veil-specific
  veilThreads: number;
  veilOrder: number;
  veilTrail: number;
  // Suminagashi-specific
  suminagashiRings: number;
  suminagashiDrift: number;
  suminagashiBloom: number;
  // Isometric City-specific
  isometricDensity: number;
  isometricHeight: number;
  isometricPalette: number;
  // Pursuit-specific
  pursuitSymmetry: number;
  pursuitSpeed: number;
  pursuitTrail: number;
  // Arboreal-specific
  arbDepth: number;
  arbSpread: number;
  arbGlow: number;
  // Etching-specific
  etchingLines: number;
  etchingWave: number;
  etchingGlow: number;
  // Kintsugi-specific
  kintsugiFragility: number;
  kintsugiGold: number;
  kintsugiTrace: number;
  // Klimt-specific
  klimtTileSize: number;
  klimtGold: number;
  klimtComplexity: number;
  // Rosette-specific
  rosettePetals: number;
  rosetteBloom: number;
  rosetteGlow: number;
  // Feedback Loop-specific
  feedbackZoom: number;
  feedbackSpiral: number;
  feedbackGlow: number;
  // Kandinsky-specific
  kandinskyForms: number;
  kandinskyChaos: number;
  kandinskyGlow: number;
  // Cobweb-specific
  cobwebDensity: number;
  cobwebDew: number;
  cobwebTension: number;
  // Frost-specific
  frostSymmetry: number;
  frostGrowth: number;
  frostGlow: number;
  // Boogie Woogie-specific
  boogieGrid: number;
  boogiePulse: number;
  boogiePalette: number;
  // Patchwork-specific
  patchworkGrid: number;
  patchworkPalette: number;
  patchworkMotion: number;
  // Risograph-specific
  risographShapes: number;
  risographShift: number;
  risographBloom: number;
  // Lens Flare-specific
  lensflareStreak: number;
  lensflareGhosts: number;
  lensflareBloom: number;
  // Radiolaria-specific
  radiolariaSymmetry: number;
  radiolariaShells: number;
  radiolariaGlow: number;
  // Stitch-specific
  stitchGrid: number;
  stitchTrail: number;
  stitchGlow: number;

  // Magnetosphere-specific
  magnetosphereParticles: number;
  magnetosphereGravity: number;
  magnetosphereTrail: number;
  // Substrate-specific
  substrateDensity: number;
  substrateSpeed: number;
  substrateGlow: number;
  // Ferrofluid
  ferrofluidDensity: number;
  ferrofluidHeight: number;
  ferrofluidIridescence: number;
  // Cataract-specific
  cataractLines: number;
  cataractWave: number;
  cataractPalette: number;
  // Homage-specific
  homageGrid: number;
  homageNesting: number;
  homagePalette: number;
  // Tracery-specific
  traceryPetals: number;
  traceryGlow: number;
  tracerySpin: number;
  // Protractor-specific
  protractorFans: number;
  protractorRings: number;
  protractorSpread: number;
  // Phyllotaxis-specific
  phyllotaxisSeeds: number;
  phyllotaxisSpin: number;
  phyllotaxisBloom: number;
  // Aether-specific
  aetherTurbulence: number;
  aetherFlow: number;
  aetherPalette: number;
  // Chromatic-specific
  chromaticDensity: number;
  chromaticSpin: number;
  chromaticShimmer: number;
  // Particle Life-specific
  particlelifePopulation: number;
  particlelifeForce: number;
  particlelifeRange: number;
  // Tableau-specific
  tableauCount: number;
  tableauMorph: number;
  tableauFlow: number;
  // Rorschach
  rorschachDrip: number;
  rorschachSpread: number;
  rorschachPalette: number;
  // Pollock-specific
  pollockViscosity: number;
  pollockChaos: number;
  pollockPalette: number;
  // Julia-specific
  juliaDetail: number;
  juliaZoom: number;
  juliaMorph: number;
  // Langton's Ant-specific
  langtonSpeed: number;
  langtonChaos: number;
  langtonTrail: number;
  anemoneArms: number;
  anemoneWave: number;
  anemoneGlow: number;
  // Meander-specific
  meanderScatter: number;
  meanderDensity: number;
  meanderFlow: number;
  // Aggregation-specific
  aggregationGrowth: number;
  aggregationDecay: number;
  aggregationGlow: number;
  // Hopf Fibers-specific
  hopfFibers: number;
  hopfSpin: number;
  hopfGlow: number;
  // Reticulae-specific
  reticulaeDensity: number;
  reticulaeVibration: number;
  reticulaeGlow: number;
  // Solid Light-specific
  solidlightBeams: number;
  solidlightHaze: number;
  solidlightDrift: number;
  // Crystal Universe-specific
  crystaluniverseGlow: number;
  crystaluniverseFlow: number;
  crystaluniverseDrift: number;
  // Skyspace-specific
  skyspaceAperture: number;
  skyspaceWarmth: number;
  skyspaceDrift: number;
  // Torus Knot-specific
  torusKnotForm: number;
  torusKnotBore: number;
  torusKnotSpeed: number;
  // Cloister-specific
  cloisterFormation: number;
  cloisterHeight: number;
  cloisterOrbit: number;
  // Melt-specific
  meltMerge: number;
  meltDrift: number;
  meltWarmth: number;
  // Shard-specific
  shardFacets: number;
  shardScatter: number;
  shardClarity: number;
  stelaeGrid: number;
  stelaeHeight: number;
  stelaeWarmth: number;
  orreryRings: number;
  orreryPatina: number;
  orreryTempo: number;
  kineticArms: number;
  kineticSway: number;
  kineticOrbit: number;
  // Braid-specific
  braidStrands: number;
  braidTwist: number;
  braidTension: number;
  braidOrbit: number;
  vesselsFill: number;
  vesselsClarity: number;
  vesselsOrbit: number;
  // Massless Suns-specific
  masslessSuns: number;
  masslessVoid: number;
  masslessDrift: number;
  masslessGlow: number;
  // Gossamer-specific
  gossamerCount: number;
  gossamerFlutter: number;
  gossamerIridescence: number;
  // Dome-specific
  domeDensity: number;
  domePalette: number;
  domeGlow: number;
  // Torque-specific
  torquePlates: number;
  torqueLean: number;
  torquePatina: number;
  // Tomography-specific
  tomographyDensity: number;
  tomographyShape: number;
  tomographyGlow: number;
  tomographyPalette: number;

  gyroidScale: number;
  gyroidWarp: number;
  gyroidFilm: number;

  descentDepth: number;
  descentWarp: number;
  descentSpeed: number;
  // Drift
  driftForm:  number;
  driftDecay: number;
  driftWarp:  number;
  // Grid Warp
  gridwarpDensity: number;
  gridwarpWarp:    number;
  gridwarpFlow:    number;
  // Heliograph
  heliographSpread: number;
  heliographPolish: number;
  heliographDepth:  number;
  // Tidal
  tidalSwell:   number;
  tidalScale:   number;
  tidalShimmer: number;
  // Specter
  specterComplexity:   number;
  specterDisplacement: number;
  specterGlow:         number;
  // Flux
  fluxGrid:        number;
  fluxLength:      number;
  fluxTurbulence:  number;
  // Oscillograph
  oscillographComplexity: number;
  oscillographTrace:      number;
  oscillographScale:      number;
  strataScale:            number;
  strataWarp:             number;
  strataHeight:           number;
  // Sonambient-specific
  sonambientDensity:   number;
  sonambientResonance: number;
  sonambientPatina:    number;
  // Aperture-specific
  apertureDensity:   number;
  apertureBreathing: number;
  apertureWarmth:    number;
  // Nimbus-specific
  nimbusCoverage:   number;
  nimbusTurbulence: number;
  nimbusLightning:  number;

  relayFormation:  number;
  relayCascade:    number;
  relayAberration: number;

  reedsVantage: number;
  reedsGlow:    number;
  reedsFlow:    number;
  // Chronicle-specific
  chronicleDepth:  number;
  chronicleHeight: number;
  chronicleOrbit:  number;
  // Filaments-specific
  filamentsDensity: number;
  filamentsClarity: number;
  filamentsSway:    number;
  // Stringer-specific
  stringerStrings:   number;
  stringerResonance: number;
  stringerGlow:      number;
  // Lamina-specific
  laminaCount:   number;
  laminaScatter: number;
  laminaWarmth:  number;
  // Dispersion-specific
  dispersionRings:   number;
  dispersionSpin:    number;
  dispersionClarity: number;
  // Foam-specific
  foamDensity: number;
  foamWall:    number;
  foamGlow:    number;
  // Dune-specific
  duneDunes: number;
  duneDepth: number;
  duneSun:   number;
  // Spire-specific
  spireFormation: number;
  spireHeight:    number;
  spireWarmth:    number;
  // Membrane-specific
  membraneDetail:    number;
  membraneAmplitude: number;
  membraneFilm:      number;
  // Cinder
  cinderDensity: number;
  cinderChaos:   number;
  cinderWarmth:  number;
  cinderGlow:    number;
  // Platter
  platterSpread: number;
  platterTilt:   number;
  platterGlow:   number;
  // Typograph
  typographColumns: number;  // 4–10 columns per row (structural)
  typographRelief:  number;  // 0–1 → amplitude pop-out scale
  typographWarmth:  number;  // 0–1 → key light / emissive warmth
  // Tape
  tapeCount:   number;  // 0–1 → 3–12 ribbon strands (structural)
  tapeFlutter: number;  // 0–1 → audio displacement amplitude
  tapeSheen:   number;  // 0–1 → material roughness (0=matte tape, 1=mirror chrome)
  // Lattice-specific
  latticeScale: number;  // 0–1 → N = 2–5 nodes per axis (structural)
  latticeWave:  number;  // 0–1 → displacement amplitude
  latticeGlow:  number;  // 0–1 → bloom + emissive brightness
  // Loom-specific
  loomDensity: number;  // 0–1 → thread count 6–MAX_DENSITY (structural)
  loomRelief:  number;  // 0–1 → max crossing Z displacement 0–0.38
  loomTexture: number;  // 0–1 → roughness 0.2 (silky) → 1.0 (coarse burlap)
  // Penumbra-specific
  penumbraForms:    number; // 1–7 floating forms (structural)
  penumbraSoftness: number; // 0–1 → shadow hardness (0=crisp, 1=wide penumbra)
  penumbraDrift:    number; // 0–1 → orbital speed of forms
  penumbraWarmth:   number; // 0–1 → key light temperature (0=cool steel, 1=warm amber)
  // Confluence-specific
  confluenceFuse:  number; // 0–1 → isolation threshold (0=separated orbs, 1=merged mass)
  confluenceOrbit: number; // 0–1 → orbital radius (0=compact, 1=spread out)
  confluenceSheen: number; // 0–1 → material (0=matte clay, 1=glossy mercury)
  // Scanfield-specific
  scanfieldLines:  number; // 0–1 → fraction of scan line rows rendered (structural)
  scanfieldDepth:  number; // 0–1 → Z displacement amplitude (audio depth)
  scanfieldWarmth: number; // 0–1 → phosphor color (0=cold blue, 0.5=green, 1=amber)
  scanfieldGlow:   number; // 0–1 → phosphor bloom brightness

  // Field Lines
  fieldlinesLines: number; // 0–1 → lines per L-shell 2–10 (structural)
  fieldlinesGlow:  number; // 0–1 → bloom strength + line brightness
  fieldlinesDrift: number; // 0–1 → camera orbit speed
  lamellaDensity:  number; // 0–1 → grid panel density (structural)
  lamellaTilt:     number; // 0–1 → maximum tilt angle 12°–72°
  lamellaIridescence: number; // 0–1 → glass iridescence (matte → soap-bubble)

  // Grotto-specific
  grottoTunnel:    number; // 0–1 → cave cross-section (narrow→wide arch) (structural)
  grottoFlux:      number; // 0–1 → caustic wave animation speed (calm→fast)
  grottoLuminance: number; // 0–1 → caustic light intensity (dim→blazing)

  // Folio-specific
  folioPlanes: number; // 0–1 → plane count 3–7 (structural)
  folioWarp:   number; // 0–1 → vertex displacement amplitude (flat → billowing)
  folioDrift:  number; // 0–1 → animation speed (glacial drift → lively weave)

  // Worm
  wormCoils:  number; // 0–1 → helix turns 2–8 (structural)
  wormScale:  number; // 0–1 → audio displacement amplitude
  wormPolish: number; // 0–1 → roughness: 0=shiny copper, 1=matte clay
  // Shimmer-specific
  shimmerDepth:  number; // 0–1 → caustic focus depth (structural: 0=diffuse wide, 1=sharp narrow)
  shimmerChop:   number; // 0–1 → wave amplitude sensitivity (0=glassy calm, 1=turbulent)
  shimmerWarmth: number; // 0–1 → caustic color temperature (0=cool lunar blue, 1=warm amber)
  // Thermal
  thermalAltitude: number; // 0–1 → camera altitude/angle (structural: 0=raking, 1=overhead scan)
  thermalContour:  number; // 0–1 → isotherm contour line density
  thermalGain:     number; // 0–1 → audio amplitude sensitivity
  // Chrome
  chromeCount:     number; // 0–1 → sphere count 1–12 (structural)
  chromeRoughness: number; // 0–1 → mirror chrome → brushed satin (material character, structural)
  chromeLift:      number; // 0–1 → audio scale/rise sensitivity
  // Incision
  incisionBlades:  number; // 0–1 → 1–7 active cut blades (structural)
  incisionWarmth:  number; // 0–1 → glow color: 0=ice-blue, 1=ember-amber
  incisionGlow:    number; // 0–1 → inner emission brightness
  // Harmonic
  harmonicRatio:  number; // 0–1 → frequency ratios (structural: (1,2,3)→(3,5,7))
  harmonicGlow:   number; // 0–1 → particle size + bloom brightness
  harmonicSpeed:  number; // 0–1 → camera orbit speed + phase drift rate

  // stacks
  stacksCount:  number; // 0–1 → box count 4–14 (structural)
  stacksDepth:  number; // 0–1 → audio extrusion amplitude
  stacksPatina: number; // 0–1 → material: 0=smooth plaster, 1=rough concrete
  // thrown
  thrownProfile:    number; // 0–1 → structural: 0=wide bowl, 1=tall vase
  thrownPlasticity: number; // 0–1 → audio deformation amplitude
  thrownShimmer:    number; // 0–1 → material: 0=raw dark clay, 1=pale glazed ceramic
  plexusStrands: number; // 0–1 → thread count per band 3–15 (structural)
  plexusSag:     number; // 0–1 → midpoint curvature: 0=straight, 1=deeply curved
  plexusGlow:    number; // 0–1 → emissive brightness intensity

  // loop
  loopForm:  number; // 0–1 → Lissajous complexity tier 0=simple loops, 1=intricate knots (structural)
  loopGlow:  number; // 0–1 → emissive brightness + bloom intensity
  loopDrift: number; // 0–1 → camera + key-light orbit speed

  // infinitum
  infinitumLoops  : number; // 0–1 → nested strip count 1–7 (structural)
  infinitumWave   : number; // 0–1 → audio wave displacement amplitude
  infinitumOrbit  : number; // 0–1 → camera orbit speed
  infinitumWarmth : number; // 0–1 → light/material warmth: 0=cool steel, 1=warm amber

  // pelagic
  pelagicDepth   : number; // 0–1 → camera depth below surface: 0=just beneath, 1=deep (structural)
  pelagicChop    : number; // 0–1 → wave amplitude / surface turbulence: 0=glassy, 1=stormy
  pelagicClarity : number; // 0–1 → water turbidity: 0=murky dark, 1=crystal clear bright floor

  // chime
  chimeCount   : number; // 0–1 → prism count 3–12 (structural)
  chimeShimmer : number; // 0–1 → glass iridescence + bloom intensity
  chimeSwing   : number; // 0–1 → pendulum swing amplitude sensitivity

  // bismuth
  bismuthScale      : number; // 0–1 → ring spatial frequency (structural)
  bismuthOxidation  : number; // 0–1 → thin-film iridescence intensity
  bismuthRelief     : number; // 0–1 → audio amplitude height sensitivity

  // scales
  scalesDensity : number; // 0–1 → grid spacing: 0=large sparse scales, 1=fine dense scales (structural)
  scalesTilt    : number; // 0–1 → audio tilt amplitude sensitivity
  scalesPolish  : number; // 0–1 → material: 0=matte clay, 1=mirror chrome

  // tesserae
  tesseraeGrid    : number; // 0–1 → camera view: 0=eye-level dramatic, 1=elevated bird's-eye (structural)
  tesseraeHeight  : number; // 0–1 → audio amplitude sensitivity for prism height
  tesseraeShimmer : number; // 0–1 → material: 0=frosted matte, 1=crystal clear iridescent

  // impasto
  impastoBundle : number; // 0–1 → stroke arrangement: 0=tight bundle, 1=spread sculptural (structural)
  impastoSwell  : number; // 0–1 → emissive glow amplitude sensitivity
  impastoDrift  : number; // 0–1 → camera orbit speed
  // anamorphic
  anamorphicDepth: number; // 0–1 → ring Z spread: 0=flat stack, 1=full 3D depth (structural)
  anamorphicFlow:  number; // 0–1 → camera orbit speed
  anamorphicGlow:  number; // 0–1 → emissive brightness + bloom intensity
  // zoetrope
  zoetropeSpiral : number; // 0–1 → spike field shape: 0=flat disc, 1=hemisphere dome (structural)
  zoetropeStrobe : number; // 0–1 → strobe flash intensity on beats
  zoetropeSpin   : number; // 0–1 → base rotation speed (tune to BPM for stroboscopic effect)
  // turing
  turingFeed     : number; // 0–1 → Gray-Scott feed rate: 0=coral spots, 0.5=labyrinth stripes, 1=worm holes (structural)
  turingSpeed    : number; // 0–1 → simulation steps per frame (0=slow gentle, 1=fast agitated)
  turingPalette  : number; // 0–1 → colour temperature: 0=cool silver-blue, 1=warm amber-gold
  // Mirror Room-specific
  mirrorcubeBounces : number; // 0–1 → reflection depth 2–14 (structural: more = deeper infinite regression)
  mirrorcubeSpread  : number; // 0–1 → orb spread from centre vs walls
  mirrorcubeGlow    : number; // 0–1 → orb brightness + bloom intensity

  morpheSensitivity : number; // 0–1 → audio morph amplitude sensitivity
  morpheFlow        : number; // 0–1 → camera orbit + lerp rate
  morphePolish      : number; // 0–1 → material polish: matte clay → mirror chrome (structural)

  // Corona-specific
  coronaLoops  : number; // 0–1 → arcs per band 1–6 (structural)
  coronaHeight : number; // 0–1 → audio amplitude sensitivity for arc height
  coronaWarmth : number; // 0–1 → palette: 0=cool blue-white plasma, 1=warm amber-gold

  // Basalt-specific
  basaltFormation : number; // 0–1 → column scale 60–100 % (structural: gap between columns)
  basaltHeat      : number; // 0–1 → lava glow intensity and colour temperature
  basaltDrift     : number; // 0–1 → camera orbit speed
  vanesGrid       : number; // 0–1 → grid spacing: 0=sparse wide field, 1=dense compact (structural)
  vanesMagnetism  : number; // 0–1 → direction-follow speed: 0=lazy drift, 1=snap
  vanesDrift      : number; // 0–1 → orbit/camera speed
  // Bas-Relief-specific
  basReliefResolution : number; // 0–1 → terrain grid density 20–100 (structural)
  basReliefDepth      : number; // 0–1 → displacement amplitude 2–16 units
  basReliefDecay      : number; // 0–1 → height-field persistence 0.82–0.99
  // Meridians-specific
  meridianSpread  : number; // 0–1 → ring spacing 0=concentric gyroscope→1=distributed (structural)
  meridianSpin    : number; // 0–1 → rotation speed scale
  meridianShimmer : number; // 0–1 → material polish matte silver→mirror chrome
  // Cairn-specific
  cairnHeight  : number; // 0–1 → stone aspect ratio: 0=flat discs, 1=rounded pebbles (structural)
  cairnSway    : number; // 0–1 → lean amplitude and surface displacement intensity
  cairnWarmth  : number; // 0–1 → key light temperature: 0=cool daylight, 1=warm amber
  // Tensegrity-specific
  tensegrityStages  : number; // 0–1 → 3–7 stacked prism stages (structural)
  tensegrityTension : number; // 0–1 → audio amplitude sensitivity / sway range
  tensegrityDrift   : number; // 0–1 → camera orbit + key-light rotation speed

  // lucent
  lucentFormation : number; // 0–1 → tube arrangement (structural): 0=corner, 0.5=fan, 1=grid
  lucentWarmth    : number; // 0–1 → palette: 0=cool blue-white fluorescent, 1=warm amber
  lucentGlow      : number; // 0–1 → bloom intensity and PointLight multiplier

  // argent
  argentArc    : number; // 0–1 → ring spread (structural): 0=tight cluster, 1=wide arc
  argentTilt   : number; // 0–1 → audio tilt-amplitude sensitivity
  argentPolish : number; // 0–1 → material: 0=matte brushed silver, 1=mirror chrome

  // tendril
  tendrDensity : number; // 0–1 → active segment count (structural): sparse → dense
  tendrFlow    : number; // 0–1 → flow field speed and turbulence evolution
  tendrTwist   : number; // 0–1 → segment orientation: 0=radial spikes → 1=tangled spirals
  tendrGlow    : number; // 0–1 → UnrealBloomPass strength and overall brightness
  // veldt
  veldScale   : number; // 0–1 → blade height 0=short lawn→1=tall reeds (structural)
  veldSway    : number; // 0–1 → sway amplitude
  veldPalette : number; // 0–1 → 0=warm golden sunset, 1=cool moonlit silver

  // akari
  akariDensity : number; // 0–1 → lantern spacing: 0=dense cluster, 1=wide sparse field (structural)
  akariWarmth  : number; // 0–1 → glow color: 0=cool blue-white, 1=warm amber
  akariDrift   : number; // 0–1 → camera drift speed and sway amplitude

  // foundry
  foundryRank   : number; // 0–1 → pipes per rank 1–5 (structural)
  foundryPatina : number; // 0–1 → material: 0=bright polished brass, 1=deep oxidized verdigris (structural)
  foundryGlow   : number; // 0–1 → inner emissive brightness + bloom intensity

  // heliostat
  heliostFormation : number; // 0–1 → mirror layout: 0=rectangular grid, 1=concentric rings (structural)
  heliostPrecision : number; // 0–1 → tracking accuracy: 0=scattered, 1=perfectly aligned
  heliostGlare     : number; // 0–1 → mirror polish: 0=satin finish, 1=near-mirror + bloom

  // opal
  opalForm    : number; // 0–1 → wave complexity: 0=long broad waves, 1=fine complex deformation (structural)
  opalFire    : number; // 0–1 → displacement amplitude sensitivity
  opalShimmer : number; // 0–1 → iridescence intensity: 0=matte milky, 1=full opalescent fire

  // datastream
  datastreamPanels     : number; // 0–1 → panel ring count 8–40 (structural)
  datastreamDescent    : number; // 0–1 → camera fall speed 0.5–4.5 units/s
  datastreamDistortion : number; // 0–1 → vertex displacement amplitude

  // umbra
  umbraHeight  : number; // 0–1 → hover height above ground (structural)
  umbraScatter : number; // 0–1 → audio sensitivity for position/scale/rotation
  umbraShadow  : number; // 0–1 → spotlight penumbra (0=crisp, 1=soft diffuse)

  // canopy
  canopyCurl   : number; // 0–1 → ceiling shape (structural): 0=flat plane, 1=cavern vault
  canopyChop   : number; // 0–1 → wave amplitude sensitivity (0=still, 1=heavily rippling)
  canopyShadow : number; // 0–1 → key-light elevation (0=raking horizontal, 1=flatter frontal)

  // skein
  skeinCount   : number; // 0–1 → flock size (structural: 60 → 1800 darts; 500 mobile)
  skeinOrder   : number; // 0–1 → formation (0=dissolved flow-field cloud, 1=tight twisting ribbon)
  skeinCamera  : number; // 0–1 → camera behaviour (structural: chase / orbit / hard-cut framings)

  // flipdot
  flipdotGrid  : number; // 0–1 → plate density (structural: 18–64 columns; 12–30 mobile)
  flipdotCurve : number; // 0–1 → wall bend (structural: flat → concave cylinder)
  flipdotSnap  : number; // 0–1 → spring stiffness / overshoot of the plates
  flipdotCamera: number; // 0–1 → camera behaviour (structural: dolly / oblique arc / hard cuts)
  // dither
  ditherForm    : number; // 0–1 → hero geometry (structural: icosphere / torus knot / twisted column)
  ditherCell    : number; // 0–1 → dither dot size 1–5 px
  ditherWarp    : number; // 0–1 → audio vertex displacement
  ditherFeedback: number; // 0–1 → feedback trail persistence/zoom
  // reliquary
  reliquaryLayers: number; // 0–1 → nested shell count 2–5 (structural)
  reliquaryWarp  : number; // 0–1 → audio facet displacement
  reliquaryCamera: number; // 0–1 → camera behaviour (structural: orbit / dolly-through / hard cuts)
  // lidar
  lidarDensity: number; // 0–1 → points per scan line (structural)
  lidarRelief : number; // 0–1 → terrain displacement
  lidarPersist: number; // 0–1 → scan afterglow length
  vesselTurns : number; // 0–1 → helix tightness (structural)
  vesselSway  : number; // 0–1 → audio tread displacement
  vesselCamera: number; // 0–1 → camera: inside shaft → outside orbit → top-down (structural)
  vesselWarmth: number; // 0–1 → light colour temperature
  vaultProfile: number; // 0–1 → arch profile: flat cycloid → round → pointed gothic (structural)
  vaultPace: number; // 0–1 → flight speed
  vaultWarmth: number; // 0–1 → light colour temperature
  pleatCrease: number; // 0–1 → fold pattern: accordion → herringbone → egg-box (structural)
  pleatDepth: number; // 0–1 → fold amplitude
  endlessFacets: number; // 0–1 → 3–8 sides per module (structural)
  endlessColonnade: number; // 0–1 → 1–5 columns (structural)
  endlessTwist: number; // 0–1 → module-to-module rotation
  endlessClimb: number; // 0–1 → ascent speed
  pleatCamera: number; // 0–1 → camera: iso ortho / low raking / top-down / auto-cut (structural)
  lidarVantage: number; // 0–1 → camera framing: low chase → oblique → top-down (structural)
}

// Interaction event dispatched to visualizations in interactive mode
export interface InteractionEvent {
  type: 'tap' | 'dragstart' | 'drag' | 'dragend' | 'hold' | 'key';
  /** Normalized [0,1] canvas X position */
  x: number;
  /** Normalized [0,1] canvas Y position */
  y: number;
  /** Normalized drag delta X since last event */
  dx?: number;
  /** Normalized drag delta Y since last event */
  dy?: number;
  /** Key character (keyboard events only) */
  key?: string;
}

// Application state
export interface AppState {
  mode: AnalysisMode;
  vizMode: VizMode;
  audioReady: boolean;
  isPlaying: boolean;
  useSample: boolean;
  userFile: File | null;
  currentObjectUrl: string | null;
  currentSampleBlobUrl: string | null;

  // Playback timing
  playStartedAt: number;
  startOffset: number;
  isSeeking: boolean;

  // Beat detection
  circleOutlineHue: number;
  detectedBPM: number;
  beatIntervalSec: number;
  lastBeatIndex: number;
  beatOffset: number;

}

// Wormhole visualization types
export interface WormholeEvent {
  time: number;
  band: number;
  magnitude: number;
  /** Pre-assigned value in [0, 1) used for deterministic density filtering by intensity. */
  spawnSeed: number;
}

export interface ActiveObject {
  band: number;
  hitTime: number;
  z: number;
  worldX: number;
  worldY: number;
  magnitude: number;
  hitFlash: number;
  expired: boolean;
}

// Audio processing state
export interface AudioProcessingState {
  // Smoothed band data
  smoothedBands: Float32Array[];
  transientValues: Float32Array;
  deltaValues: Float32Array;

  // Auto-gain trackers
  autoGainBands: AutoGainTracker[];

  // Transient detection
  transientBands: TransientState[];

  // Delta (rate of change) detection
  deltaBands: DeltaState[];

  // Waveform time-domain data
  waveformData: Float32Array;

  // Spectral centroid
  smoothedCentroid: number;
  centroidYOffset: number;

  // Octave-based state (tunnel mode)
  smoothedOctaves: Float32Array;
  octaveTransients: TransientState[];
  octaveTransientValues: Float32Array;
  octaveDeltas: DeltaState[];
  octaveDeltaValues: Float32Array;
  autoGainOctaves: AutoGainTracker;
}

export interface AutoGainTracker {
  peaks: Float32Array;
  idx: number;
}

export interface TransientState {
  avg: number;
  multiplier: number;
}

export interface DeltaState {
  prevMean: number;
  smoothed: number;
}

// Error types
export class AudioInitError extends Error {
  constructor(
    message: string,
    public originalError?: Error
  ) {
    super(message);
    this.name = 'AudioInitError';
  }
}

export class BPMDetectionError extends Error {
  constructor(
    message: string,
    public originalError?: Error
  ) {
    super(message);
    this.name = 'BPMDetectionError';
  }
}

// BPM detection result
export interface BPMData {
  bpm: number;
  beatOffset: number;
}

// MIDI mapping types
export interface MidiMapping {
  channel: number; // 1–16
  cc: number;      // 0–127
}
export type MidiMappings = Partial<Record<keyof Config, MidiMapping>>;
