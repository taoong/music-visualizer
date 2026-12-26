/**
 * Constants for the Music Visualizer
 */
import type { FrequencyBand, Octave } from '../types';

// Mobile detection
export const isMobile =
  /Android|iPhone|iPad|iPod|webOS/i.test(navigator.userAgent) ||
  (navigator.maxTouchPoints > 1 && window.innerWidth < 1024);

// Visualization constants
export const SPIKES_PER_BAND = isMobile ? 30 : 60;

// Frequency band definitions
export const BANDS: FrequencyBand[] = [
  {
    name: 'sub',
    loHz: 20,
    hiHz: 60,
    scale: 3.0,
    sens: 'sensSub',
    sliderId: 'sens-sub',
    attack: 0.5,
    release: 0.08,
    defaultSens: 1.5,
  },
  {
    name: 'bass',
    loHz: 60,
    hiHz: 250,
    scale: 4.0,
    sens: 'sensBass',
    sliderId: 'sens-bass',
    attack: 0.55,
    release: 0.09,
    defaultSens: 1.2,
  },
  {
    name: 'lowMid',
    loHz: 250,
    hiHz: 500,
    scale: 6.0,
    sens: 'sensLowMid',
    sliderId: 'sens-low-mid',
    attack: 0.62,
    release: 0.1,
    defaultSens: 1.8,
  },
  {
    name: 'mid',
    loHz: 500,
    hiHz: 2000,
    scale: 8.0,
    sens: 'sensMid',
    sliderId: 'sens-mid',
    attack: 0.7,
    release: 0.11,
    defaultSens: 2.0,
  },
  {
    name: 'upperMid',
    loHz: 2000,
    hiHz: 4000,
    scale: 10.0,
    sens: 'sensUpperMid',
    sliderId: 'sens-upper-mid',
    attack: 0.78,
    release: 0.12,
    defaultSens: 2.0,
  },
  {
    name: 'presence',
    loHz: 4000,
    hiHz: 6000,
    scale: 12.0,
    sens: 'sensPresence',
    sliderId: 'sens-presence',
    attack: 0.83,
    release: 0.13,
    defaultSens: 2.0,
  },
  {
    name: 'brilliance',
    loHz: 6000,
    hiHz: 20000,
    scale: 14.0,
    sens: 'sensBrilliance',
    sliderId: 'sens-brilliance',
    attack: 0.88,
    release: 0.14,
    defaultSens: 2.0,
  },
];
export const BAND_COUNT = BANDS.length;

// Octave-based tunnel constants
export const OCTAVE_COUNT = 10;
export const OCTAVES: Octave[] = [
  { loHz: 27.5, hiHz: 55 },
  { loHz: 55, hiHz: 110 },
  { loHz: 110, hiHz: 220 },
  { loHz: 220, hiHz: 440 },
  { loHz: 440, hiHz: 880 },
  { loHz: 880, hiHz: 1760 },
  { loHz: 1760, hiHz: 3520 },
  { loHz: 3520, hiHz: 7040 },
  { loHz: 7040, hiHz: 14080 },
  { loHz: 14080, hiHz: 20000 },
];
export const OCTAVE_SCALES = [6.0, 5.0, 4.0, 3.5, 3.0, 3.0, 3.5, 4.0, 5.0, 6.0];

// Tunnel rendering constants
export const TUNNEL_GLOW_PASSES = [
  { widthMult: 6.0, alphaMult: 0.25 }, // outer glow
  { widthMult: 3.0, alphaMult: 0.55 }, // body
  { widthMult: 1.0, alphaMult: 1.0 }, // core
];
export const TUNNEL_BASE_BRIGHTNESS = 40;
export const TUNNEL_PERSPECTIVE_POWER = 1.8;
export const TUNNEL_PULSE_SCALE = 0.15;

// Auto-gain constants
export const AUTO_GAIN_FRAMES = isMobile ? 150 : 300;
export const AUTO_GAIN_FLOOR = 0.01;

// Transient detection constants
export const TRANSIENT_THRESHOLD = 1.8;
export const TRANSIENT_DECAY = 0.85;
export const TRANSIENT_BOOST = 1.5;
export const TRANSIENT_AVG_ALPHA = 0.05;

// Delta detection constants
export const DELTA_ATTACK = 0.7;
export const DELTA_RELEASE = 0.08;
export const DELTA_SPIKE_WIDTH_MIN = 0.08;
export const DELTA_SPIKE_WIDTH_MAX = 0.35;
export const DELTA_LENGTH_BOOST = 0.3;
export const DELTA_BRIGHTNESS_BOOST = 60;

// Spectral centroid constants
export const CENTROID_LOW_HZ = 80;
export const CENTROID_HIGH_HZ = 8000;
export const CENTROID_LOG_LOW = Math.log(CENTROID_LOW_HZ);
export const CENTROID_LOG_HIGH = Math.log(CENTROID_HIGH_HZ);
export const CENTROID_LOG_RANGE = CENTROID_LOG_HIGH - CENTROID_LOG_LOW;
export const CENTROID_SMOOTHING = 0.06;
export const CENTROID_Y_RANGE = 0.15;

// Default configuration
export const DEFAULT_CONFIG = {
  // Freq mode (7 bands)
  sensSub: 1.5,
  sensBass: 1.2,
  sensLowMid: 1.8,
  sensMid: 2.0,
  sensUpperMid: 2.0,
  sensPresence: 2.0,
  sensBrilliance: 2.0,
  // Shared
  spikeScale: 1.2,
  rotationSpeed: 0.3,
  masterVolume: 0.25,
  decayRate: 0.88, // Default decay rate (0.0 = instant, 1.0 = no decay)
  intensity: 1.0,
  beatDivision: 1,
  // Highway-specific
  highwayCamFollow: 0.35,
  highwayHorizon: 0.35,
  highwayRoadWidth: 0.46,
  highwayDaySpeed: 0.5,
  // Sculpture-specific
  sculptureZoom: 0.5,
  // Circle-specific
  circleImageRotation: 0.5,
  // Rippletank-specific
  rippletankBeatFreq: 1,
  rippletankWaterSpeed: 0.5,
  rippletankBeatSurge: 0.5,
  // Cymatics-specific
  cymaticsBeatFreq: 1,
  cymaticsSandSize: 0.5,
  cymaticsSandSpeed: 0.5,
  // Attractor-specific
  attractorChaos: 0.6,
  attractorTrailLength: 0.5,
  // String Art-specific
  stringartPins: 100,
  stringartMultiplier: 3,
  stringartSpeed: 1.0,
  // Constellation-specific
  constellationStarCount: 0.5,
  constellationConnRange: 0.4,
  constellationDriftSpeed: 0.3,
  // Waterfall-specific
  waterfallScrollSpeed: 0.4,
  waterfallGain: 0.125,
  waterfallHue: 0.7,
  // Marbling-specific
  marblingHue: 0.0,
  marblingZoom: 0.35,
  marblingSpeed: 0.4,
  // Truchet-specific
  truchetGrid: 0.35,
  truchetSpeed: 0.6,
  truchetGlow: 1.0,
  // Topography-specific
  topographyResolution: 35,
  topographyLevels: 7,
  topographySpeed: 0.5,
  // Growth-specific
  growthSpeed: 0.5,
  growthTension: 0.5,
  growthRepulsion: 0.5,
  // Pixel Sort-specific
  pixelsortThreshold: 0.45,
  pixelsortSpan: 0.40,
  pixelsortHue: 0.0,
  // Echoes-specific
  echoesDepth: 60,
  echoesTwist: 0.2,
  echoesScale: 0.6,
  // Geodesic-specific
  geodesicShells: 3,
  geodesicSpin: 1.0,
  geodesicGlow: 1.5,
  // Ribbons-specific
  ribbonsCount: 7,
  ribbonsWave: 1.0,
  ribbonsShimmer: 0.5,
  // Infinity Net-specific
  infinitynetScale: 0.3,
  infinitynetBreathe: 0.7,
  infinitynetPalette: 0.0,
  // Arabesque-specific
  arabesqueSteps: 80,
  arabesqueSpeed: 0.4,
  arabesqueTrail: 0.65,
  // Murmuration-specific
  murmuBirds: 800,
  murmuCohesion: 0.5,
  murmuTrail: 0.6,
  // Epicycles-specific
  epicyclesCycles: 0.7,
  epicyclesSpeed: 0.3,
  epicyclesTrail: 0.5,
  // Knot-specific
  knotsBeatFreq: 1,
  knotsGlow: 1.0,
  knotsSpeed: 0.5,
  // Penrose-specific
  penroseDensity: 0.5,
  penroseSpin: 0.3,
  penroseGlow: 1.0,
  // Fractal Flame-specific
  flameDensity: 0.5,
  flameGlow: 1.0,
  flameMutation: 0.4,
  // Disorders-specific
  disordersGrid: 16,
  disordersChaos: 0.2,
  disordersInterrupt: 0.5,
  // Black Wave-specific
  blackwaveDensity: 0.5,
  blackwaveSwell: 0.4,
  blackwaveHue: 0.5,
  // Origami-specific
  origamiFold: 0.5,
  origamiGrid: 14,
  origamiWave: 0.5,
  // Light Field-specific
  lightfieldGrid: 0.5,
  lightfieldFlow: 0.4,
  lightfieldGlow: 1.0,
  // Brush-specific
  brushStrokes: 0.5,
  brushWeight: 0.5,
  brushTrail: 0.6,
  // Aurora-specific
  auroraFlow: 0.4,
  auroraLayers: 0.5,
  auroraGlow: 0.6,
  // Glitch-specific
  glitchDistort: 0.5,
  glitchSplit: 0.5,
  glitchNoise: 0.4,
  // Warp-specific
  warpSpeed: 0.4,
  warpDensity: 0.5,
  warpTrail: 0.6,
  // Vortex-specific
  vortexArms: 0.5,
  vortexTwist: 0.5,
  vortexSpeed: 0.5,
  // Lumia-specific
  lumiaForms: 0.5,
  lumiaDrift: 0.4,
  lumiaGlow: 0.6,
  // WoodMirror-specific
  woodmirrorDensity: 0.5,
  woodmirrorDepth: 0.55,
  woodmirrorSpeed: 0.45,
  // Moire-specific
  moireRings: 32,
  moireInterference: 1.0,
  moireContrast: 1.5,
  // Noctiluca-specific
  noctilucaDrift: 0.3,
  noctilucaBloom: 0.5,
  noctilucaWake:  0.55,

  tesseractLayers: 3,
  tesseractSpin:   0.5,
  tesseractGlow:   0.6,
  // Super Forms-specific
  supershapesSymmetry: 0.45,
  supershapesMorph:    0.60,
  supershapesGlow:     0.55,
  // Corridor-specific
  corridorSpeed:   0.5,
  corridorDepth:   8,
  corridorPalette: 0.6,
  // Riemann Sphere-specific
  riemannSpin: 0.4,
  riemannTilt: 0.4,
  riemannGlow: 0.6,
  // Glyphs-specific
  glyphsDensity: 0.4,
  glyphsScale:   0.4,
  glyphsDrift:   0.4,
  // Prism-specific
  prismFilm:    0.35,   // base film thickness — starts in blue/green soap-film range
  prismFlow:    0.40,   // moderate drift speed
  prismShimmer: 0.65,   // vivid iridescence by default
  // Cloth/Tapestry-specific
  clothDrape:   0.50,   // moderate gravity
  clothRipple:  0.50,   // moderate audio-force strength
  clothShimmer: 0.55,   // vivid metallic iridescence
  // Veil-specific
  veilThreads:   0.35,  // ~480 threads desktop / ~160 mobile
  veilOrder:     0.50,  // balanced smoke/crystal
  veilTrail:     0.55,  // moderate trail persistence
  // Suminagashi-specific
  suminagashiRings: 0.40, // moderate ring spawn rate
  suminagashiDrift: 0.35, // gentle source drift
  suminagashiBloom: 0.50, // balanced glow and trail
  // Isometric City
  isometricDensity: 0.45, // mid-range zoom: balanced city view
  isometricHeight:  0.55, // moderate height sensitivity
  isometricPalette: 0.05, // near-neon night by default
  // Pursuit
  pursuitSymmetry: 0.33, // N=6 (hexagon) — balanced spiral arms
  pursuitSpeed:    0.40, // moderate chase velocity
  pursuitTrail:    0.60, // medium-long persistence for mandala build-up
  // Arboreal-specific
  arbDepth:  0.50, // depth 4 — rich branching with good performance
  arbSpread: 0.42, // ~30° branching angle — balanced tree/coral shape
  arbGlow:   0.60, // vivid neon bloom with moderate trail
  // Etching-specific
  etchingLines: 10,   // 10 strokes per zone — visible hatching density
  etchingWave:  0.35, // moderate spatial frequency — organic undulation
  etchingGlow:  0.55, // balanced brightness and halo
  // Kintsugi-specific
  kintsugiFragility: 0.50, // moderate crack density on beats
  kintsugiGold:      0.45, // warm amber-gold by default
  kintsugiTrace:     0.50, // medium persistence — cracks linger ~3 seconds
  // Klimt-specific
  klimtTileSize:     0.50, // medium tile density
  klimtGold:         0.65, // warm vivid gold
  klimtComplexity:   0.55, // moderately ornate decorations
  // Rosette-specific
  rosettePetals: 0.40, // base petal count near 5 — rich without being too dense
  rosetteBloom:  0.75, // generous pen extension — vivid spirograph petal shapes
  rosetteGlow:   0.72, // moderate trail — mandala layering without full smear
  // Feedback Loop-specific
  feedbackZoom:   0.55, // moderate convergence — neither too tight nor too slow
  feedbackSpiral: 0.20, // gentle rotation — soft spiral rather than concentric
  feedbackGlow:   0.60, // solid ring brightness with visible glow
  // Kandinsky-specific
  kandinskyForms: 8,    // 8 forms per band (56 total) — painterly density
  kandinskyChaos: 0.40, // moderate drift — contemplative but alive
  kandinskyGlow:  0.65, // vivid glow and gentle trail persistence
  // Cobweb-specific
  cobwebDensity: 0.50, // mid complexity — 16 spokes, 10 rings
  cobwebDew:     0.55, // moderate dew-drop glow
  cobwebTension: 0.55, // moderate strand vibration
  // Frost
  frostSymmetry: 6,    // hexagonal (snowflake) symmetry
  frostGrowth:   1.0,  // medium branch density
  frostGlow:     1.0,  // medium bloom intensity
  // Boogie Woogie
  boogieGrid:    0.4,  // medium grid density
  boogiePulse:   0.6,  // moderate beat-burst intensity
  boogiePalette: 0.0,  // classic Mondrian (light mode)
  // Patchwork
  patchworkGrid:    0.35, // medium-coarse cell density
  patchworkPalette: 0.2,  // warm folk quilt palette
  patchworkMotion:  0.5,  // moderate pattern animation

  risographShapes: 2,    // 2 shapes per ink layer
  risographShift:  0.5,  // moderate mis-registration on beats
  risographBloom:  0.5,  // moderate glow halo
  // Lens Flare defaults
  lensflareStreak: 0.55, // moderate anamorphic streak length
  lensflareGhosts: 0.5,  // moderate ghost bokeh
  lensflareBloom:  0.5,  // moderate central bloom radius
  // Radiolaria defaults
  radiolariaSymmetry: 12, // 12-fold symmetry (like a radiolarian diatom)
  radiolariaShells:    4, // 4 concentric shells
  radiolariaGlow:    0.6, // vivid phosphor glow with moderate trail
  // Stitch defaults
  stitchGrid:  16,  // 16 px cell → medium-fine cross-stitch needlework
  stitchTrail: 0.6, // moderate thread persistence
  stitchGlow:  0.5, // moderate phosphor bloom around each X stitch

  // Magnetosphere defaults
  magnetosphereParticles: 0.45, // medium-density swarm
  magnetosphereGravity:   0.45, // moderate attractor pull
  magnetosphereTrail:     0.55, // medium comet tail persistence
  // Substrate defaults
  substrateDensity: 0.45, // medium crystal density
  substrateSpeed:   0.45, // moderate growth speed
  substrateGlow:    0.60, // vivid neon glow with moderate trail persistence
  // Ferrofluid defaults
  ferrofluidDensity:     0.40, // medium hex grid — balanced spike count
  ferrofluidHeight:      0.50, // moderate amplitude sensitivity
  ferrofluidIridescence: 0.55, // lightly iridescent tips, still reads as dark liquid
  // Cataract-specific
  cataractLines:   20,   // 20 wave bands — clear bands without feeling congested
  cataractWave:    0.55, // moderate amplitude — curves visible but don't cross
  cataractPalette: 0.20, // mostly Riley monochrome with a hint of color
  // Homage-specific
  homageGrid:    1,    // single central composition by default
  homageNesting: 6,    // 6 nested squares — rich but readable Albers study
  homagePalette: 0.15, // warm Albers "Solar" palette with a hint of cool
  // Tracery-specific
  traceryPetals: 6,    // 6 radial divisions — classic Gothic triforium rhythm
  traceryGlow:   0.6,  // vivid stained-glass inner light
  tracerySpin:   0.3,  // gentle clockwise drift
  // Protractor-specific
  protractorFans:   5,   // 5 fans — full compass-rose aesthetic from the start
  protractorRings:  12,  // 12 concentric arcs — rich rainbow banding
  protractorSpread: 0.5, // 165° sweep — fans overlap and blend without fully merging
  // Phyllotaxis defaults
  phyllotaxisSeeds: 500, // rich lattice showing clear Fibonacci spiral arms
  phyllotaxisSpin:  0.4, // gentle rotation — arms emerge without dizzying spin
  phyllotaxisBloom: 0.6, // responsive blooming without overwhelming at rest

  aetherTurbulence: 0.5, // moderate warp — shows both smooth and complex zones
  aetherFlow:       0.4, // gentle drift — patterns evolve without dizzying churn
  aetherPalette:    0.9, // vivid chromatic — full nebula colour field from the start

  // Chromatic defaults
  chromaticDensity: 0.35, // medium stripe count — clear rainbow bands without fine moiré
  chromaticSpin:    0.30, // gentle rotation — gratings slowly orbit each other
  chromaticShimmer: 0.60, // vivid but not blown-out
  // Particle Life
  particlelifePopulation: 0.45, // moderate swarm density
  particlelifeForce:      0.50, // balanced attraction/repulsion
  particlelifeRange:      0.40, // ~136px range — local clusters
  // Tableau
  tableauCount: 0.35, // ~10 shapes per ensemble — crisp formations without clutter
  tableauMorph: 0.50, // medium morph speed — snappy but readable transitions
  tableauFlow:  0.45, // gentle drift — compositions float without dizziness
  // Rorschach
  rorschachDrip:    0.55, // moderate flow — ink builds without flooding
  rorschachSpread:  0.50, // half bleed — organic edges without losing shape definition
  rorschachPalette: 0.05, // near-monochrome — classic Warhol black ink, faint chromatic tint
  // Pollock defaults
  pollockViscosity: 0.50, // medium-weight drips — visible strokes without flooding
  pollockChaos:     0.40, // moderate turbulence — some wobble, no full splatter chaos
  pollockPalette:   0.20, // mostly Pollock earth tones with slight chromatic tint
  // Julia defaults
  juliaDetail: 0.45, // ~56 iterations — crisp fractal boundary, smooth enough for 60fps
  juliaZoom:   0.15, // ~2.7× zoom — shows full fractal with room to zoom in
  juliaMorph:  0.50, // moderate audio warp — responsive without wild distortion
  // Langton's Ant defaults
  langtonSpeed: 0.40, // moderate step rate — highways emerge without dizzying blur
  langtonChaos: 0.10, // slight rule deviation — mostly deterministic Langton behavior
  langtonTrail: 0.65, // persistent trails — tapestry accumulates while old paths gently fade
  anemoneArms: 0.40,  // 5 arms per band — rich but not overcrowded
  anemoneWave: 0.40,  // gentle organic undulation
  anemoneGlow: 0.55,  // vivid bioluminescent bloom
  // Meander defaults
  meanderScatter: 0.50, // balanced scatter — visible diffusion without losing line identity
  meanderDensity: 0.60, // enough particles to build up richly within a few seconds
  meanderFlow:    0.40, // moderate drift — paths evolve but hold their shape
  // Aggregation
  aggregationGrowth: 1.0, // mid-range expansion rate
  aggregationDecay:  0.4, // moderate age fade
  aggregationGlow:   0.5, // moderate bloom halo
  // Hopf Fibers defaults
  hopfFibers: 16,   // fibers per band — rich but not overwhelming
  hopfSpin:   0.50, // gentle rotation — topology is visible without dizzying spin
  hopfGlow:   0.55, // warm neon persistence
  // Reticulae defaults
  reticulaeDensity:   0.50, // mid-range mesh — ~15×9 grid
  reticulaeVibration: 0.50, // moderate node oscillation
  reticulaeGlow:      0.55, // vivid metallic bloom without washing out
  // Solid Light defaults
  solidlightBeams: 0.5,  // ~4 beams at default
  solidlightHaze:  0.55, // moderate particle density
  solidlightDrift: 0.35, // gentle camera drift
  // Crystal Universe defaults
  crystaluniverseGlow:  0.55, // moderate point size and halo
  crystaluniverseFlow:  0.40, // gentle drift and forward travel
  crystaluniverseDrift: 0.45, // moderate lateral camera sweep
  // Skyspace defaults
  skyspaceAperture: 0.45, // mid-size opening — a generous skylight
  skyspaceWarmth:   0.40, // slightly warm — pre-dawn golden light
  skyspaceDrift:    0.30, // gentle meditative camera drift
  // Torus Knot defaults
  torusKnotForm:  0.0,  // (2,3) trefoil — the simplest classic knot
  torusKnotBore:  0.5,  // mid-sized tube cross-section
  torusKnotSpeed: 0.4,  // moderate flight speed

  cloisterFormation: 0.66, // ~3 rows of columns
  cloisterHeight:    0.70, // amplitude-to-height sensitivity
  cloisterOrbit:     0.40, // camera orbit speed
  // Melt defaults
  meltMerge:  0.40, // smooth-min k — 0=distinct spheres, 1=deeply fused
  meltDrift:  0.40, // animation / orbit speed
  meltWarmth: 0.50, // subsurface warmth intensity
  // Shard defaults
  shardFacets:  0.45, // 0=few faces (angular) → 1=many faces (complex crystal)
  shardScatter: 0.50, // orbital radius (tight cluster → spread field)
  shardClarity: 0.70, // 0=frosted opaque → 1=clear glass transmission
  stelaeGrid:   0.50, // 0–1 → 4–16 columns per side
  stelaeHeight: 1.00, // amplitude sensitivity
  stelaeWarmth: 0.55, // 0=cool overcast → 1=warm golden hour
  orreryRings:  0.50, // 0–1 → 2–7 orbital rings
  orreryPatina: 0.20, // 0=bright brass → 1=aged verdigris
  orreryTempo:  0.40, // base orbital speed
  // Kinetic defaults
  kineticArms:  0.50, // 0–1 → 2–7 arms
  kineticSway:  1.00, // 0–2 sway amplitude
  kineticOrbit: 0.50, // 0–2 camera/mobile orbit speed
  // Braid defaults
  braidStrands: 0.67, // 0–1 → 3–7 strands (structural)
  braidTwist:   0.30, // 0–1 → 1–7.5 twist turns
  braidTension: 0.60, // 0–1 amplitude-to-radius scale
  braidOrbit:   0.50, // 0–2 camera orbit speed
  vesselsFill:    0.45, // 0–1 base liquid level + amplitude sensitivity
  vesselsClarity: 0.70, // 0–1 glass clarity (0=frosted, 1=crystal clear)
  vesselsOrbit:   0.40, // 0–1 camera drift speed
  // Massless Suns-specific
  masslessSuns:  0.55, // 0–1 → 8–36 sun count (structural)
  masslessVoid:  0.18, // 0–0.5 fraction of dark/void anti-suns (structural)
  masslessDrift: 0.50, // 0–2 camera + sphere drift speed
  masslessGlow:  0.60, // 0–2 bloom strength and halo radius
  // Gossamer
  gossamerCount:       0.42, // 0–1 → 4–21 membrane planes (structural)
  gossamerFlutter:     0.50, // 0–1 audio displacement amplitude
  gossamerIridescence: 0.65, // 0–1 thin-film iridescence vividness
  // Dome
  domeDensity: 0.45, // 0–1 → geodesic subdivision detail 1/2/3 (structural)
  domePalette: 0.00, // 0–1 warm amber → cool sapphire colour temperature
  domeGlow:    0.60, // 0–1 emissive + bloom intensity
  // Torque
  torquePlates: 0.50,
  torqueLean:   0.55,
  torquePatina: 0.35,

  tomographyDensity: 0.50, // 0–1 → 3–20 scan planes (structural)
  tomographyShape:   0.30, // 0–1 → sphere → torus → figure-8 (structural)
  tomographyGlow:    0.30, // 0–1 → contour line width
  tomographyPalette: 0.00, // 0–1 → cold blue → phosphor green → warm amber

  gyroidScale: 0.50, // 0–1 → gyroid spatial frequency (small=wide tunnels, large=tight lattice)
  gyroidWarp:  0.50, // 0–1 → audio warp strength
  gyroidFilm:  0.50, // 0–1 → thin-film iridescence intensity

  descentDepth: 0.60, // 0–1 → fold iterations 3–6 (structural: fewer=fast, more=intricate)
  descentWarp:  0.50, // 0–1 → audio deformation strength
  descentSpeed: 0.35, // 0–1 → camera flight velocity
  // Drift
  driftForm:  0.30, // 0–1 → torus tube radius 0.20–1.10 (structural)
  driftDecay: 0.72, // 0–1 → feedback persistence (0=fast fade, 1=very long)
  driftWarp:  0.50, // 0–1 → vertex displacement amplitude from feedback brightness
  // Grid Warp
  gridwarpDensity: 0.45, // 0–1 → grid resolution (structural)
  gridwarpWarp:    0.55, // 0–1 → displacement budget / audio pull sensitivity
  gridwarpFlow:    0.35, // 0–1 → ambient drift speed / node response rate
  // Heliograph
  heliographSpread: 0.55, // 0–1 → arc span 28°–144° (structural)
  heliographPolish: 0.70, // 0–1 → roughness: 0=matte aluminium, 1=perfect mirror (structural)
  heliographDepth:  0.60, // 0–1 → audio-driven vertex displacement amplitude
  // Tidal
  tidalSwell:   0.40, // 0–1 → 0=long deep swells, 1=short choppy chop (structural)
  tidalScale:   0.45, // 0–1 → wave height amplitude
  tidalShimmer: 0.60, // 0–1 → specular shininess + bloom intensity
  // Specter
  specterComplexity:   0.70, // 0–1 → harmonic complexity: 0=simple dipoles only, 1=all 7 modes active (structural)
  specterDisplacement: 0.40, // 0–1 → amplitude sensitivity / displacement scale
  specterGlow:         0.60, // 0–1 → emissive ridge brightness + bloom strength
  // Flux
  fluxGrid:       isMobile ? 5 : 7, // needles per axis (structural: 3–10)
  fluxLength:     0.40,             // 0–1 → field half-size (controls spread of lattice)
  fluxTurbulence: 0.55,             // 0–1 → turbulence amplitude (how violently bands twist needles)
  oscillographComplexity: isMobile ? 2 : 3, // 1–5 integer, Lissajous ratio tier (structural)
  oscillographTrace:      0.50,             // 0–1 → phosphor persistence (0=fast decay, 1=long trail)
  oscillographScale:      0.50,             // 0–1 → audio amplitude sensitivity
  strataScale:            0.40,             // 0–1 → terrain zoom (0=zoomed-in, 1=wide panorama; structural)
  strataWarp:             0.30,             // 0–1 → domain-warp chaos (0=smooth, 1=fractured)
  strataHeight:           0.40,             // 0–1 → camera altitude (0=low dramatic, 1=high overhead)
  // Sonambient-specific
  sonambientDensity:   0.50,  // 0–1 → rod grid density (structural: 10–20 per side desktop, 8–14 mobile)
  sonambientResonance: 0.50,  // 0–1 → oscillation amplitude (audio sensitivity)
  sonambientPatina:    0.30,  // 0–1 → material roughness (0=mirror polished, 1=brushed matte)
  // Aperture-specific
  apertureDensity:   0.45,  // 0–1 → hole grid scale (coarse few-large → fine many-small; structural)
  apertureBreathing: 0.55,  // 0–1 → audio hole-dilation sensitivity
  apertureWarmth:    0.60,  // 0–1 → inner glow intensity
  // Nimbus-specific
  nimbusCoverage:   0.50,   // 0–1 → cloud density / opacity (near-empty wisps → dense overcast; structural)
  nimbusTurbulence: 0.40,   // 0–1 → domain-warp chaos (calm smooth billows → violent storm)
  nimbusLightning:  0.55,   // 0–1 → beat flash + internal backlight intensity

  relayFormation:  0.40,    // 0–1 → node cluster spread (tight 3D ball → wide open constellation; structural)
  relayCascade:    0.65,    // 0–1 → feedback cascade depth (fast fade → deep signal memory)
  relayAberration: 0.35,    // 0–1 → chromatic RGB channel separation (clean → heavy VHS aberration)

  reedsVantage: 0.20,   // 0–1 → camera elevation: 0=inside field at eye level, 1=overhead (structural)
  reedsGlow:    0.65,   // 0–1 → bloom strength + emissive brightness scale
  reedsFlow:    0.40,   // 0–1 → sway/bend amplitude + camera orbit speed
  // Chronicle-specific
  chronicleDepth:  0.45, // 0–1 → history depth MIN_ROWS–MAX_ROWS (structural)
  chronicleHeight: 0.55, // 0–1 → amplitude-to-height sensitivity
  chronicleOrbit:  0.40, // 0–1 → camera orbit speed + elevation
  // Filaments-specific
  filamentsDensity: 0.45, // 0–1 → strand count (sparse curtain → dense forest, structural)
  filamentsClarity: 0.55, // 0–1 → transmission 0=frosted amber → 1=clear glass (material)
  filamentsSway:    0.50, // 0–1 → audio sway displacement amplitude
  // Stringer-specific
  stringerStrings:   0.35, // 0–1 → string count structural (20–200 desktop / 10–60 mobile)
  stringerResonance: 0.50, // 0–1 → vibration amplitude sensitivity
  stringerGlow:      0.55, // 0–1 → bloom strength + emissive brightness
  // Lamina-specific
  laminaCount:   170,  // plate count (50–300 desktop; scaled on mobile)
  laminaScatter: 0.55, // 0–1 → beat scatter impulse strength
  laminaWarmth:  0.62, // 0–1 → 0=cool steel-blue, 1=warm amber-gold
  // Dispersion
  dispersionRings:   7,    // 2–7 concentric rings (structural)
  dispersionSpin:    0.55, // 0–1 audio sensitivity to rotation speed
  dispersionClarity: 0.6,  // 0–1 frosted → clear glass
  // Foam-specific
  foamDensity: 0.40, // 0–1 → Voronoi cell scale (structural)
  foamWall:    0.55, // 0–1 → cell-wall brightness / thickness
  foamGlow:    0.50, // 0–1 → overall luminosity + camera distance
  // Dune
  duneDunes: 0.40, // 0=long desert dunes, 1=fine beach ripples (structural)
  duneDepth: 0.50, // 0–1 → audio amplitude sensitivity
  duneSun:   0.20, // 0=near horizon (max drama), 1=overhead (flat)
  // Spire
  spireFormation: 0.50, // 0–1 → 4–12 spires per side (structural)
  spireHeight:    0.55, // 0–1 → amplitude sensitivity / max height
  spireWarmth:    0.25, // 0=cold obsidian moonlight, 1=warm sandstone sundown
  // Membrane
  membraneDetail:    0.40, // 0–1 → mesh segment count (structural: 20–60 desktop, 16–28 mobile)
  membraneAmplitude: 0.60, // 0–1 → wave displacement amplitude
  membraneFilm:      0.40, // 0–1 → thin-film thickness 0=thin blue shimmer, 1=full soap-bubble spectrum
  // Cinder
  cinderDensity: 0.45, // 0–1 → ring buffer size (structural: sparse ember→dense cloud)
  cinderChaos:   0.55, // 0–1 → sinusoidal nonlinearity blend (0=geometric IFS, 1=organic flame)
  cinderWarmth:  0.65, // 0–1 → palette: 0=cool electric blue, 1=warm amber
  cinderGlow:    0.60, // 0–1 → point brightness / bloom intensity
  // Platter
  platterSpread: 0.85, // 0.4–1.8 → Y separation between discs (structural)
  platterTilt:   0.55, // 0–1 → audio tilt amplitude (structural)
  platterGlow:   0.45, // 0–1 → inner emissive + bloom intensity
  // Typograph
  typographColumns: 7,    // 4–10 → columns per row (structural)
  typographRelief:  0.55, // 0–1 → amplitude pop-out scale
  typographWarmth:  0.70, // 0–1 → key light warmth / emissive temperature
  // Tape
  tapeCount:   0.45, // 0–1 → 3–12 ribbon strands (structural)
  tapeFlutter: 0.55, // 0–1 → audio displacement amplitude
  tapeSheen:   0.35, // 0–1 → material roughness (0=matte tape, 1=mirror chrome)
  // Lattice
  latticeScale: 0.5,  // 0–1 → N = 2–5 nodes per axis (structural)
  latticeWave:  0.55, // 0–1 → displacement amplitude
  latticeGlow:  0.45, // 0–1 → bloom + emissive brightness
  loomDensity: 0.5,  // 0–1 → thread count 6–MAX_DENSITY (structural)
  loomRelief:  0.5,  // 0–1 → max crossing Z displacement
  loomTexture: 0.5,  // 0–1 → roughness (silky → burlap)
  // Penumbra-specific
  penumbraForms:    7,    // 1–7 floating forms (structural)
  penumbraSoftness: 0.5,  // 0–1 → shadow softness
  penumbraDrift:    0.3,  // 0–1 → orbital speed
  penumbraWarmth:   0.6,  // 0–1 → key light warmth
  // Confluence-specific
  confluenceFuse:  0.45,  // 0–1 → isolation threshold (structural)
  confluenceOrbit: 0.50,  // 0–1 → orbital radius (structural)
  confluenceSheen: 0.30,  // 0–1 → material polish
  // Scanfield-specific
  scanfieldLines:  0.75,  // 0–1 → scan line row fraction (structural)
  scanfieldDepth:  0.60,  // 0–1 → Z displacement amplitude
  scanfieldWarmth: 0.40,  // 0–1 → phosphor color (0=cold, 0.5=green, 1=amber)
  scanfieldGlow:   0.55,  // 0–1 → phosphor bloom brightness
  // Field Lines
  fieldlinesLines: 0.50,  // 0–1 → lines per L-shell 2–10 (structural)
  fieldlinesGlow:  0.60,  // 0–1 → bloom strength + line brightness
  fieldlinesDrift: 0.40,  // 0–1 → camera orbit speed
  lamellaDensity:  0.40,  // 0–1 → grid panel density (structural)
  lamellaTilt:     0.55,  // 0–1 → maximum tilt angle 12°–72°
  lamellaIridescence: 0.30, // 0–1 → glass iridescence

  // Grotto
  grottoTunnel:    0.45,  // 0–1 → cave cross-section (structural)
  grottoFlux:      0.45,  // 0–1 → caustic wave speed
  grottoLuminance: 0.55,  // 0–1 → light intensity

  // Folio
  folioPlanes: 0.50, // 0–1 → plane count 3–7 (structural)
  folioWarp:   0.50, // 0–1 → vertex displacement amplitude
  folioDrift:  0.50, // 0–1 → animation speed

  // Worm
  wormCoils:  0.17, // 0–1 → ~3 helix turns (structural)
  wormScale:  0.55, // 0–1 → audio displacement amplitude
  wormPolish: 0.30, // 0–1 → roughness (shiny copper → matte clay)
  // Shimmer
  shimmerDepth:  0.40, // 0–1 → caustic focus depth (structural)
  shimmerChop:   0.50, // 0–1 → wave amplitude sensitivity
  shimmerWarmth: 0.50, // 0–1 → caustic colour temperature
  // Thermal
  thermalAltitude: 0.30, // 0–1 → camera altitude (structural: 0=raking, 1=overhead)
  thermalContour:  0.50, // 0–1 → isotherm contour line density
  thermalGain:     0.50, // 0–1 → audio amplitude sensitivity
  // Chrome
  chromeCount:     0.45, // 0–1 → ~6 spheres (structural)
  chromeRoughness: 0.05, // 0–1 → mirror chrome → brushed satin (structural)
  chromeLift:      0.50, // 0–1 → audio scale/rise sensitivity
  // Incision
  incisionBlades:  0.86, // 0–1 → 7 blades (structural, ~0.86 = all 7)
  incisionWarmth:  0.65, // 0–1 → glow color: amber (default warm)
  incisionGlow:    0.55, // 0–1 → inner emission brightness
  // Harmonic
  harmonicRatio:  0.0,  // 0–1 → frequency ratios (structural)
  harmonicGlow:   0.55, // 0–1 → particle size + bloom brightness
  harmonicSpeed:  0.35, // 0–1 → camera orbit + phase drift speed

  // stacks
  stacksCount:  0.3,  // → 7 boxes
  stacksDepth:  0.5,  // moderate extrusion amplitude
  stacksPatina: 0.2,  // smooth plaster
  thrownProfile:    0.3,  // slightly toward vase
  thrownPlasticity: 0.55, // moderate deformation
  thrownShimmer:    0.2,  // mostly dark clay with hints of sheen
  plexusStrands: 0.5,  // → ~9 threads per band
  plexusSag:     0.4,  // moderate curvature
  plexusGlow:    0.55, // medium brightness

  // loop
  loopForm:  0.33, // tier 0 (simple loops) by default
  loopGlow:  0.50, // medium bloom
  loopDrift: 0.40, // gentle drift

  // infinitum
  infinitumLoops  : 0.43, // ~4 strips at default
  infinitumWave   : 0.55, // moderate wave amplitude
  infinitumOrbit  : 0.35, // gentle camera orbit
  infinitumWarmth : 0.45, // slightly warm steel

  // pelagic
  pelagicDepth   : 0.3,  // moderate depth — close enough to surface to see Snell's window clearly
  pelagicChop    : 0.45, // slightly active surface
  pelagicClarity : 0.65, // good visibility, see the floor caustics

  // chime
  chimeCount   : 0.44, // ≈ 7 prisms (3 + 0.44*9 ≈ 7)
  chimeShimmer : 0.55, // moderate iridescence
  chimeSwing   : 0.50, // medium swing sensitivity

  // bismuth
  bismuthScale      : 0.50, // mid-range ring frequency
  bismuthOxidation  : 0.60, // moderate iridescence
  bismuthRelief     : 0.60, // moderate height sensitivity

  // scales
  scalesDensity : 0.55, // moderate scale density
  scalesTilt    : 0.60, // moderate tilt sensitivity
  scalesPolish  : 0.55, // moderate metallic polish

  // tesserae
  tesseraeGrid    : 0.0,  // eye-level view by default
  tesseraeHeight  : 0.55, // moderate amplitude sensitivity
  tesseraeShimmer : 0.60, // moderately crystal-clear glass

  // impasto
  impastoBundle : 0.80, // spread arrangement by default
  impastoSwell  : 0.65, // moderate glow sensitivity
  impastoDrift  : 0.50, // medium camera drift

  // anamorphic
  anamorphicDepth: 0.7,  // deep 3D spread by default
  anamorphicFlow:  0.4,  // gentle orbit
  anamorphicGlow:  0.6,  // moderate emissive bloom

  // zoetrope
  zoetropeSpiral : 0.20, // slight dome curve by default — not fully flat
  zoetropeStrobe : 0.65, // fairly strong strobe to demonstrate the effect
  zoetropeSpin   : 0.40, // moderate spin — near the golden-angle sweet-spot at BPM ~140
  // turing
  turingFeed    : 0.35, // mid-range: labyrinthine stripes by default
  turingSpeed   : 0.45, // moderate speed
  turingPalette : 0.35, // slightly cool — silver-blue tending toward neutral
  mirrorcubeBounces : 0.50, // 8 reflections by default
  mirrorcubeSpread  : 0.60, // orbs spread out toward walls
  mirrorcubeGlow    : 0.50, // medium brightness

  morpheSensitivity : 0.60, // mid amplitude sensitivity
  morpheFlow        : 0.45, // moderate orbit/lerp speed
  morphePolish      : 0.60, // slightly polished metal

  coronaLoops  : 0.50, // 3–4 arcs per band by default
  coronaHeight : 0.55, // moderate arc height sensitivity
  coronaWarmth : 0.65, // warm amber-gold tone

  basaltFormation : 0.50, // mid-range column density
  basaltHeat      : 0.55, // moderate lava glow
  basaltDrift     : 0.40, // gentle camera orbit
  vanesGrid      : 0.50,
  vanesMagnetism : 0.45,
  vanesDrift     : 0.40,
  // Bas-Relief-specific
  basReliefResolution : 0.50, // 0–1 → grid density 20–100 (structural)
  basReliefDepth      : 0.50, // 0–1 → displacement amplitude 2–16 units
  basReliefDecay      : 0.65, // 0–1 → height-field persistence 0.82–0.99
  // Meridians-specific
  meridianSpread  : 0.30, // 0–1 → ring spacing concentric→distributed (structural)
  meridianSpin    : 0.50, // 0–1 → rotation speed scale
  meridianShimmer : 0.25, // 0–1 → material polish matte silver→mirror chrome
  // Cairn
  cairnHeight  : 0.50, // 0–1 → stone aspect ratio flat discs→rounded pebbles (structural)
  cairnSway    : 0.55, // 0–1 → lean amplitude and surface displacement intensity
  cairnWarmth  : 0.60, // 0–1 → key light temperature cool daylight→warm amber
  // Tensegrity defaults
  tensegrityStages  : 1.00, // 0–1 → 3–7 stages; 1.0 = 7 (structural)
  tensegrityTension : 0.50, // 0–1 → audio amplitude sensitivity
  tensegrityDrift   : 0.45, // 0–1 → camera orbit speed

  // lucent
  lucentFormation : 0.0,  // 0=corner Flavin installation
  lucentWarmth    : 0.5,  // neutral white
  lucentGlow      : 0.5,  // moderate bloom

  // argent
  argentArc    : 0.5,  // mid-spread arc
  argentTilt   : 0.5,  // moderate tilt sensitivity
  argentPolish : 0.6,  // slightly polished steel

  // tendril
  tendrDensity : 0.65, // moderately dense field
  tendrFlow    : 0.4,  // gentle flow
  tendrTwist   : 0.75, // mostly tangled spirals
  tendrGlow    : 0.6,  // moderate bloom

  // veldt
  veldScale   : 0.5,  // medium-height grass
  veldSway    : 0.5,  // moderate sway
  veldPalette : 0.0,  // warm golden sunset

  // akari
  akariDensity : 0.6,  // moderately dense lantern field
  akariWarmth  : 0.75, // warm amber glow (Japanese lantern feel)
  akariDrift   : 0.4,  // gentle drift speed

  // foundry
  foundryRank   : 0.5,   // 3 pipes per rank (mid-density)
  foundryPatina : 0.65,  // leans verdigris for the warm-dark aesthetic
  foundryGlow   : 0.5,   // moderate inner glow

  // heliostat
  heliostFormation : 0.0,  // start in rectangular grid
  heliostPrecision : 0.6,  // decent tracking — not perfect, not scattered
  heliostGlare     : 0.5,  // mid polish

  // opal
  opalForm    : 0.5,   // mid-complexity waves
  opalShimmer : 0.65,  // visible opalescence without being garish
  opalFire    : 0.5,   // moderate displacement

  // datastream
  datastreamPanels     : 0.4,  // 20 panels — decent ring density without overdraw
  datastreamDescent    : 0.4,  // moderate fall speed
  datastreamDistortion : 0.5,  // readable displacement

  // umbra
  umbraHeight  : 0.4,  // moderate hover — compact readable shadows
  umbraScatter : 0.6,  // good audio response without being jittery
  umbraShadow  : 0.25, // slightly soft shadows with clear edges

  // canopy
  canopyCurl   : 0.35, // slight vault — interesting depth without full enclosure
  canopyChop   : 0.55, // moderate wave amplitude — clearly reactive
  canopyShadow : 0.30, // raking light — strong facet drama
  // skein
  skeinCount   : 0.6,
  skeinOrder   : 0.55,
  skeinCamera  : 0.2,
  // flipdot
  flipdotGrid  : 0.45,
  flipdotCurve : 0.3,
  flipdotSnap  : 0.5,
  flipdotCamera: 0.25,
  // dither
  ditherForm    : 0.2,
  ditherCell    : 0.4,
  ditherWarp    : 0.6,
  ditherFeedback: 0.5,
  // reliquary
  reliquaryLayers: 0.6,
  reliquaryWarp  : 0.6,
  reliquaryCamera: 0.2,
  // lidar
  lidarDensity: 0.7,
  lidarRelief : 0.6,
  lidarPersist: 0.5,
  lidarVantage: 0.25,
  vesselTurns : 0.4,
  vesselSway  : 0.6,
  vesselCamera: 0.1,
  vesselWarmth: 0.6,
  vaultProfile: 0.3,
  vaultPace: 0.5,
  vaultWarmth: 0.6,
  pleatCrease: 0.2,
  pleatDepth: 0.6,
  pleatCamera: 0.1,
  endlessFacets: 0.5,
  endlessColonnade: 0,
  endlessTwist: 0.3,
  endlessClimb: 0.5,
};

// FFT and decay constants
export const FFT_SIZE = isMobile ? 128 : 256;
export const DECAY_RATE_BASELINE = 0.88;
export const DECAY_RATE_EXPONENT = 3;

// Sentinel identifying the bundled sample track (not a fetchable path —
// engine.ts loads it via a dynamic import of src/assets/sampleAudio.ts).
export const SAMPLE_URL = 'sample.mp3';
export const SAMPLE_BPM = 140;
