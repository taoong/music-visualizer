/**
 * MIDI Manager — Web MIDI API access, CC listener, mapping storage
 */
import type { Config, MidiMapping, MidiMappings } from '../types';

const STORAGE_KEY = 'visualizer-midi-mappings';

// Config key → slider DOM ID
const CONFIG_TO_SLIDER: Record<keyof Config, string> = {
  sensSub: 'sens-sub',
  sensBass: 'sens-bass',
  sensLowMid: 'sens-low-mid',
  sensMid: 'sens-mid',
  sensUpperMid: 'sens-upper-mid',
  sensPresence: 'sens-presence',
  sensBrilliance: 'sens-brilliance',
  spikeScale: 'spike-scale',
  decayRate: 'decay-rate',
  rotationSpeed: 'rotation-speed',
  intensity: 'viz-intensity',
  beatDivision: 'beat-division',
  masterVolume: 'master-volume',
  highwayCamFollow: 'highway-cam-follow',
  highwayHorizon: 'highway-horizon',
  highwayRoadWidth: 'highway-road-width',
  highwayDaySpeed: 'highway-day-speed',
  sculptureZoom: 'sculpture-zoom',
  circleImageRotation: 'circle-image-rotation',
  rippletankBeatFreq: 'rippletank-beat-freq',
  rippletankWaterSpeed: 'rippletank-water-speed',
  rippletankBeatSurge: 'rippletank-beat-surge',
  cymaticsBeatFreq: 'cymatics-beat-freq',
  cymaticsSandSize: 'cymatics-sand-size',
  cymaticsSandSpeed: 'cymatics-sand-speed',
  attractorChaos: 'attractor-chaos',
  attractorTrailLength: 'attractor-trail-length',
  stringartPins: 'stringart-pins',
  stringartMultiplier: 'stringart-multiplier',
  stringartSpeed: 'stringart-speed',
  constellationStarCount: 'constellation-star-count',
  constellationConnRange: 'constellation-conn-range',
  constellationDriftSpeed: 'constellation-drift-speed',
  waterfallScrollSpeed: 'waterfall-scroll-speed',
  waterfallGain: 'waterfall-gain',
  waterfallHue: 'waterfall-hue',
  marblingHue: 'marbling-hue',
  marblingZoom: 'marbling-zoom',
  marblingSpeed: 'marbling-speed',
  truchetGrid: 'truchet-grid',
  truchetSpeed: 'truchet-speed',
  truchetGlow: 'truchet-glow',
  topographyResolution: 'topography-resolution',
  topographyLevels: 'topography-levels',
  topographySpeed: 'topography-speed',
  growthSpeed: 'growth-speed',
  growthTension: 'growth-tension',
  growthRepulsion: 'growth-repulsion',
  pixelsortThreshold: 'pixelsort-threshold',
  pixelsortSpan: 'pixelsort-span',
  pixelsortHue: 'pixelsort-hue',
  echoesDepth: 'echoes-depth',
  echoesTwist: 'echoes-twist',
  echoesScale: 'echoes-scale',
  geodesicShells: 'geodesic-shells',
  geodesicSpin: 'geodesic-spin',
  geodesicGlow: 'geodesic-glow',
  ribbonsCount: 'ribbons-count',
  ribbonsWave: 'ribbons-wave',
  ribbonsShimmer: 'ribbons-shimmer',
  infinitynetScale: 'infinitynet-scale',
  infinitynetBreathe: 'infinitynet-breathe',
  infinitynetPalette: 'infinitynet-palette',
  arabesqueSteps: 'arabesque-steps',
  arabesqueSpeed: 'arabesque-speed',
  arabesqueTrail: 'arabesque-trail',
  murmuBirds: 'murmu-birds',
  murmuCohesion: 'murmu-cohesion',
  murmuTrail: 'murmu-trail',
  epicyclesCycles: 'epicycles-cycles',
  epicyclesSpeed: 'epicycles-speed',
  epicyclesTrail: 'epicycles-trail',
  knotsBeatFreq: 'knots-beat-freq',
  knotsGlow: 'knots-glow',
  knotsSpeed: 'knots-speed',
  penroseDensity: 'penrose-density',
  penroseSpin: 'penrose-spin',
  penroseGlow: 'penrose-glow',
  flameDensity: 'flame-density',
  flameGlow: 'flame-glow',
  flameMutation: 'flame-mutation',
  disordersGrid: 'disorders-grid',
  disordersChaos: 'disorders-chaos',
  disordersInterrupt: 'disorders-interrupt',
  blackwaveDensity: 'blackwave-density',
  blackwaveSwell: 'blackwave-swell',
  blackwaveHue: 'blackwave-hue',
  origamiFold: 'origami-fold',
  origamiGrid: 'origami-grid',
  origamiWave: 'origami-wave',
  lightfieldGrid: 'lightfield-grid',
  lightfieldFlow: 'lightfield-flow',
  lightfieldGlow: 'lightfield-glow',
  brushStrokes: 'brush-strokes',
  brushWeight: 'brush-weight',
  brushTrail: 'brush-trail',
  auroraFlow: 'aurora-flow',
  auroraLayers: 'aurora-layers',
  auroraGlow: 'aurora-glow',
  glitchDistort: 'glitch-distort',
  glitchSplit: 'glitch-split',
  glitchNoise: 'glitch-noise',
  warpSpeed: 'warp-speed',
  warpDensity: 'warp-density',
  warpTrail: 'warp-trail',
  vortexArms: 'vortex-arms',
  vortexTwist: 'vortex-twist',
  vortexSpeed: 'vortex-speed',
  lumiaForms: 'lumia-forms',
  lumiaDrift: 'lumia-drift',
  lumiaGlow: 'lumia-glow',
  woodmirrorDensity: 'woodmirror-density',
  woodmirrorDepth: 'woodmirror-depth',
  woodmirrorSpeed: 'woodmirror-speed',
  moireRings: 'moire-rings',
  moireInterference: 'moire-interference',
  moireContrast: 'moire-contrast',
  noctilucaDrift: 'noctiluca-drift',
  noctilucaBloom: 'noctiluca-bloom',
  noctilucaWake:  'noctiluca-wake',
  tesseractLayers: 'tesseract-layers',
  tesseractSpin:   'tesseract-spin',
  tesseractGlow:   'tesseract-glow',
  supershapesSymmetry: 'supershapes-symmetry',
  supershapesMorph:    'supershapes-morph',
  supershapesGlow:     'supershapes-glow',
  corridorSpeed:   'corridor-speed',
  corridorDepth:   'corridor-depth',
  corridorPalette: 'corridor-palette',
  riemannSpin: 'riemann-spin',
  riemannTilt: 'riemann-tilt',
  riemannGlow: 'riemann-glow',
  glyphsDensity: 'glyphs-density',
  glyphsScale:   'glyphs-scale',
  glyphsDrift:   'glyphs-drift',
  prismFilm:     'prism-film',
  prismFlow:     'prism-flow',
  prismShimmer:  'prism-shimmer',
  clothDrape:    'cloth-drape',
  clothRipple:   'cloth-ripple',
  clothShimmer:  'cloth-shimmer',
  veilThreads:    'veil-threads',
  veilOrder:      'veil-order',
  veilTrail:      'veil-trail',
  suminagashiRings: 'suminagashi-rings',
  suminagashiDrift: 'suminagashi-drift',
  suminagashiBloom: 'suminagashi-bloom',
  isometricDensity: 'isometric-density',
  isometricHeight:  'isometric-height',
  isometricPalette: 'isometric-palette',
  pursuitSymmetry:  'pursuit-symmetry',
  pursuitSpeed:     'pursuit-speed',
  pursuitTrail:     'pursuit-trail',
  arbDepth:  'arb-depth',
  arbSpread: 'arb-spread',
  arbGlow:   'arb-glow',
  etchingLines: 'etching-lines',
  etchingWave:  'etching-wave',
  etchingGlow:  'etching-glow',
  kintsugiFragility: 'kintsugi-fragility',
  kintsugiGold:      'kintsugi-gold',
  kintsugiTrace:     'kintsugi-trace',
  klimtTileSize:     'klimt-tile-size',
  klimtGold:         'klimt-gold',
  klimtComplexity:   'klimt-complexity',
  rosettePetals: 'rosette-petals',
  rosetteBloom:  'rosette-bloom',
  rosetteGlow:   'rosette-glow',
  feedbackZoom:   'feedback-zoom',
  feedbackSpiral: 'feedback-spiral',
  feedbackGlow:   'feedback-glow',
  kandinskyForms: 'kandinsky-forms',
  kandinskyChaos: 'kandinsky-chaos',
  kandinskyGlow:  'kandinsky-glow',
  cobwebDensity: 'cobweb-density',
  cobwebDew:     'cobweb-dew',
  cobwebTension: 'cobweb-tension',
  frostSymmetry: 'frost-symmetry',
  frostGrowth:   'frost-growth',
  frostGlow:     'frost-glow',
  boogieGrid:      'boogie-grid',
  boogiePulse:     'boogie-pulse',
  boogiePalette:   'boogie-palette',
  patchworkGrid:   'patchwork-grid',
  patchworkPalette:'patchwork-palette',
  patchworkMotion: 'patchwork-motion',
  risographShapes:  'risograph-shapes',
  risographShift:   'risograph-shift',
  risographBloom:   'risograph-bloom',
  lensflareStreak:  'lensflare-streak',
  lensflareGhosts:  'lensflare-ghosts',
  lensflareBloom:   'lensflare-bloom',
  radiolariaSymmetry: 'radiolaria-symmetry',
  radiolariaShells:   'radiolaria-shells',
  radiolariaGlow:     'radiolaria-glow',
  stitchGrid:  'stitch-grid',
  stitchTrail: 'stitch-trail',
  stitchGlow:  'stitch-glow',
  magnetosphereParticles: 'magnetosphere-particles',
  magnetosphereGravity:   'magnetosphere-gravity',
  magnetosphereTrail:     'magnetosphere-trail',
  // Substrate
  substrateDensity: 'substrate-density',
  substrateSpeed:   'substrate-speed',
  substrateGlow:    'substrate-glow',
  ferrofluidDensity:     'ferrofluid-density',
  ferrofluidHeight:      'ferrofluid-height',
  ferrofluidIridescence: 'ferrofluid-iridescence',
  cataractLines:   'cataract-lines',
  cataractWave:    'cataract-wave',
  cataractPalette: 'cataract-palette',
  homageGrid:    'homage-grid',
  homageNesting: 'homage-nesting',
  homagePalette: 'homage-palette',
  traceryPetals: 'tracery-petals',
  traceryGlow:   'tracery-glow',
  tracerySpin:   'tracery-spin',
  protractorFans:   'protractor-fans',
  protractorRings:  'protractor-rings',
  protractorSpread: 'protractor-spread',
  phyllotaxisSeeds: 'phyllotaxis-seeds',
  phyllotaxisSpin:  'phyllotaxis-spin',
  phyllotaxisBloom: 'phyllotaxis-bloom',
  aetherTurbulence: 'aether-turbulence',
  aetherFlow:       'aether-flow',
  aetherPalette:    'aether-palette',
  chromaticDensity: 'chromatic-density',
  chromaticSpin:    'chromatic-spin',
  chromaticShimmer: 'chromatic-shimmer',
  particlelifePopulation: 'particlelife-population',
  particlelifeForce:      'particlelife-force',
  particlelifeRange:      'particlelife-range',
  tableauCount: 'tableau-count',
  tableauMorph: 'tableau-morph',
  tableauFlow:  'tableau-flow',
  rorschachDrip:    'rorschach-drip',
  rorschachSpread:  'rorschach-spread',
  rorschachPalette: 'rorschach-palette',
  pollockViscosity: 'pollock-viscosity',
  pollockChaos:     'pollock-chaos',
  pollockPalette:   'pollock-palette',
  juliaDetail:      'julia-detail',
  juliaZoom:        'julia-zoom',
  juliaMorph:       'julia-morph',
  langtonSpeed:     'langton-speed',
  langtonChaos:     'langton-chaos',
  langtonTrail:     'langton-trail',
  anemoneArms:      'anemone-arms',
  anemoneWave:      'anemone-wave',
  anemoneGlow:      'anemone-glow',
  meanderScatter:       'meander-scatter',
  meanderDensity:       'meander-density',
  meanderFlow:          'meander-flow',
  aggregationGrowth:    'aggregation-growth',
  aggregationDecay:     'aggregation-decay',
  aggregationGlow:      'aggregation-glow',
  hopfFibers:           'hopf-fibers',
  hopfSpin:             'hopf-spin',
  hopfGlow:             'hopf-glow',
  reticulaeDensity:     'reticulae-density',
  reticulaeVibration:   'reticulae-vibration',
  reticulaeGlow:        'reticulae-glow',
  solidlightBeams:      'solidlight-beams',
  solidlightHaze:       'solidlight-haze',
  solidlightDrift:      'solidlight-drift',
  crystaluniverseGlow:  'crystaluniverse-glow',
  crystaluniverseFlow:  'crystaluniverse-flow',
  crystaluniverseDrift: 'crystaluniverse-drift',
  skyspaceAperture: 'skyspace-aperture',
  skyspaceWarmth:   'skyspace-warmth',
  skyspaceDrift:    'skyspace-drift',
  torusKnotForm:  'torusknot-form',
  torusKnotBore:  'torusknot-bore',
  torusKnotSpeed: 'torusknot-speed',
  cloisterFormation: 'cloister-formation',
  cloisterHeight:    'cloister-height',
  cloisterOrbit:     'cloister-orbit',
  meltMerge:  'melt-merge',
  meltDrift:  'melt-drift',
  meltWarmth: 'melt-warmth',
  shardFacets:  'shard-facets',
  shardScatter: 'shard-scatter',
  shardClarity: 'shard-clarity',
  stelaeGrid:   'stelae-grid',
  stelaeHeight: 'stelae-height',
  stelaeWarmth: 'stelae-warmth',
  orreryRings:  'orrery-rings',
  orreryPatina: 'orrery-patina',
  orreryTempo:  'orrery-tempo',
  kineticArms:  'kinetic-arms',
  kineticSway:  'kinetic-sway',
  kineticOrbit: 'kinetic-orbit',
  braidStrands: 'braid-strands',
  braidTwist:   'braid-twist',
  braidTension: 'braid-tension',
  braidOrbit:   'braid-orbit',
  vesselsFill:    'vessels-fill',
  vesselsClarity: 'vessels-clarity',
  vesselsOrbit:   'vessels-orbit',
  masslessSuns:  'massless-suns',
  masslessVoid:  'massless-void',
  masslessDrift: 'massless-drift',
  masslessGlow:  'massless-glow',
  gossamerCount:       'gossamer-count',
  gossamerFlutter:     'gossamer-flutter',
  gossamerIridescence: 'gossamer-iridescence',
  domeDensity: 'dome-density',
  domePalette: 'dome-palette',
  domeGlow:    'dome-glow',
  torquePlates: 'torque-plates',
  torqueLean:   'torque-lean',
  torquePatina: 'torque-patina',
  tomographyDensity: 'tomography-density',
  tomographyShape:   'tomography-shape',
  tomographyGlow:    'tomography-glow',
  tomographyPalette: 'tomography-palette',

  gyroidScale: 'gyroid-scale',
  gyroidWarp:  'gyroid-warp',
  gyroidFilm:  'gyroid-film',

  descentDepth: 'descent-depth',
  descentWarp:  'descent-warp',
  descentSpeed: 'descent-speed',
  driftForm:  'drift-form',
  driftDecay: 'drift-decay',
  driftWarp:  'drift-warp',
  gridwarpDensity: 'gridwarp-density',
  gridwarpWarp:    'gridwarp-warp',
  gridwarpFlow:    'gridwarp-flow',
  heliographSpread: 'heliograph-spread',
  heliographPolish: 'heliograph-polish',
  heliographDepth:  'heliograph-depth',
  tidalSwell:   'tidal-swell',
  tidalScale:   'tidal-scale',
  tidalShimmer: 'tidal-shimmer',
  specterComplexity:   'specter-complexity',
  specterDisplacement: 'specter-displacement',
  specterGlow:         'specter-glow',
  fluxGrid:        'flux-grid',
  fluxLength:      'flux-length',
  fluxTurbulence:  'flux-turbulence',
  oscillographComplexity: 'oscillograph-complexity',
  oscillographTrace:      'oscillograph-trace',
  oscillographScale:      'oscillograph-scale',
  strataScale:            'strata-scale',
  strataWarp:             'strata-warp',
  strataHeight:           'strata-height',
  sonambientDensity:   'sonambient-density',
  sonambientResonance: 'sonambient-resonance',
  sonambientPatina:    'sonambient-patina',
  apertureDensity:   'aperture-density',
  apertureBreathing: 'aperture-breathing',
  apertureWarmth:    'aperture-warmth',
  nimbusCoverage:   'nimbus-coverage',
  nimbusTurbulence: 'nimbus-turbulence',
  nimbusLightning:  'nimbus-lightning',

  relayFormation:  'relay-formation',
  relayCascade:    'relay-cascade',
  relayAberration: 'relay-aberration',

  reedsVantage: 'reeds-vantage',
  reedsGlow:    'reeds-glow',
  reedsFlow:    'reeds-flow',
  chronicleDepth:  'chronicle-depth',
  chronicleHeight: 'chronicle-height',
  chronicleOrbit:  'chronicle-orbit',
  filamentsDensity: 'filaments-density',
  filamentsClarity: 'filaments-clarity',
  filamentsSway:    'filaments-sway',
  stringerStrings:   'stringer-strings',
  stringerResonance: 'stringer-resonance',
  stringerGlow:      'stringer-glow',
  laminaCount:   'lamina-count',
  laminaScatter: 'lamina-scatter',
  laminaWarmth:  'lamina-warmth',
  dispersionRings:   'dispersion-rings',
  dispersionSpin:    'dispersion-spin',
  dispersionClarity: 'dispersion-clarity',
  foamDensity: 'foam-density',
  foamWall:    'foam-wall',
  foamGlow:    'foam-glow',
  duneDunes: 'dune-dunes',
  duneDepth: 'dune-depth',
  duneSun:   'dune-sun',
  spireFormation: 'spire-formation',
  spireHeight:    'spire-height',
  spireWarmth:    'spire-warmth',
  membraneDetail:    'membrane-detail',
  membraneAmplitude: 'membrane-amplitude',
  membraneFilm:      'membrane-film',
  cinderDensity: 'cinder-density',
  cinderChaos:   'cinder-chaos',
  cinderWarmth:  'cinder-warmth',
  cinderGlow:    'cinder-glow',
  platterSpread: 'platter-spread',
  platterTilt:   'platter-tilt',
  platterGlow:   'platter-glow',
  typographColumns: 'typograph-columns',
  typographRelief:  'typograph-relief',
  typographWarmth:  'typograph-warmth',
  tapeCount:   'tape-count',
  tapeFlutter: 'tape-flutter',
  tapeSheen:   'tape-sheen',
  latticeScale: 'lattice-scale',
  latticeWave:  'lattice-wave',
  latticeGlow:  'lattice-glow',
  loomDensity: 'loom-density',
  loomRelief:  'loom-relief',
  loomTexture: 'loom-texture',
  // Penumbra-specific
  penumbraForms:    'penumbra-forms',
  penumbraSoftness: 'penumbra-softness',
  penumbraDrift:    'penumbra-drift',
  penumbraWarmth:   'penumbra-warmth',
  // Confluence-specific
  confluenceFuse:  'confluence-fuse',
  confluenceOrbit: 'confluence-orbit',
  confluenceSheen: 'confluence-sheen',
  scanfieldLines:  'scanfield-lines',
  scanfieldDepth:  'scanfield-depth',
  scanfieldWarmth: 'scanfield-warmth',
  scanfieldGlow:   'scanfield-glow',
  fieldlinesLines: 'fieldlines-lines',
  fieldlinesGlow:  'fieldlines-glow',
  fieldlinesDrift: 'fieldlines-drift',
  lamellaDensity:  'lamella-density',
  lamellaTilt:     'lamella-tilt',
  lamellaIridescence: 'lamella-iridescence',
  grottoTunnel:    'grotto-tunnel',
  grottoFlux:      'grotto-flux',
  grottoLuminance: 'grotto-luminance',
  folioPlanes: 'folio-planes',
  folioWarp:   'folio-warp',
  folioDrift:  'folio-drift',
  wormCoils:   'worm-coils',
  wormScale:   'worm-scale',
  wormPolish:  'worm-polish',
  shimmerDepth:  'shimmer-depth',
  shimmerChop:   'shimmer-chop',
  shimmerWarmth: 'shimmer-warmth',
  thermalAltitude: 'thermal-altitude',
  thermalContour:  'thermal-contour',
  thermalGain:     'thermal-gain',
  chromeCount:     'chrome-count',
  chromeRoughness: 'chrome-roughness',
  chromeLift:      'chrome-lift',
  incisionBlades:  'incision-blades',
  incisionWarmth:  'incision-warmth',
  incisionGlow:    'incision-glow',
  harmonicRatio:  'harmonic-ratio',
  harmonicGlow:   'harmonic-glow',
  harmonicSpeed:  'harmonic-speed',
  stacksCount:    'stacks-count',
  stacksDepth:    'stacks-depth',
  stacksPatina:   'stacks-patina',
  thrownProfile:    'thrown-profile',
  thrownPlasticity: 'thrown-plasticity',
  thrownShimmer:    'thrown-shimmer',
  plexusStrands:  'plexus-strands',
  plexusSag:      'plexus-sag',
  plexusGlow:     'plexus-glow',
  loopForm:       'loop-form',
  loopGlow:       'loop-glow',
  loopDrift:      'loop-drift',
  infinitumLoops  : 'infinitum-loops',
  infinitumWave   : 'infinitum-wave',
  infinitumOrbit  : 'infinitum-orbit',
  infinitumWarmth : 'infinitum-warmth',
  pelagicDepth    : 'pelagic-depth',
  pelagicChop     : 'pelagic-chop',
  pelagicClarity  : 'pelagic-clarity',
  chimeCount   : 'chime-count',
  chimeShimmer : 'chime-shimmer',
  chimeSwing   : 'chime-swing',
  bismuthScale      : 'bismuth-scale',
  bismuthOxidation  : 'bismuth-oxidation',
  bismuthRelief     : 'bismuth-relief',
  scalesDensity : 'scales-density',
  scalesTilt    : 'scales-tilt',
  scalesPolish  : 'scales-polish',
  tesseraeGrid    : 'tesserae-grid',
  tesseraeHeight  : 'tesserae-height',
  tesseraeShimmer : 'tesserae-shimmer',
  impastoBundle   : 'impasto-bundle',
  impastoSwell    : 'impasto-swell',
  impastoDrift    : 'impasto-drift',
  anamorphicDepth : 'anamorphic-depth',
  anamorphicFlow  : 'anamorphic-flow',
  anamorphicGlow  : 'anamorphic-glow',
  zoetropeSpiral  : 'zoetrope-spiral',
  zoetropeStrobe  : 'zoetrope-strobe',
  zoetropeSpin    : 'zoetrope-spin',
  // turing
  turingFeed      : 'turing-feed',
  turingSpeed     : 'turing-speed',
  turingPalette   : 'turing-palette',
  mirrorcubeBounces : 'mirrorcube-bounces',
  mirrorcubeSpread  : 'mirrorcube-spread',
  mirrorcubeGlow    : 'mirrorcube-glow',
  morpheSensitivity : 'morphe-sensitivity',
  morpheFlow        : 'morphe-flow',
  morphePolish      : 'morphe-polish',
  coronaLoops  : 'corona-loops',
  coronaHeight : 'corona-height',
  coronaWarmth : 'corona-warmth',

  basaltFormation : 'basalt-formation',
  basaltHeat      : 'basalt-heat',
  basaltDrift     : 'basalt-drift',
  vanesGrid      : 'vanes-grid',
  vanesMagnetism : 'vanes-magnetism',
  vanesDrift     : 'vanes-drift',
  basReliefResolution : 'bas-relief-resolution',
  basReliefDepth      : 'bas-relief-depth',
  basReliefDecay      : 'bas-relief-decay',
  meridianSpread  : 'meridian-spread',
  meridianSpin    : 'meridian-spin',
  meridianShimmer : 'meridian-shimmer',
  cairnHeight  : 'cairn-height',
  cairnSway    : 'cairn-sway',
  cairnWarmth  : 'cairn-warmth',
  tensegrityStages  : 'tensegrity-stages',
  tensegrityTension : 'tensegrity-tension',
  tensegrityDrift   : 'tensegrity-drift',

  // lucent
  lucentFormation : 'lucent-formation',
  lucentWarmth    : 'lucent-warmth',
  lucentGlow      : 'lucent-glow',

  // argent
  argentArc    : 'argent-arc',
  argentTilt   : 'argent-tilt',
  argentPolish : 'argent-polish',

  // tendril
  tendrDensity : 'tendr-density',
  tendrFlow    : 'tendr-flow',
  tendrTwist   : 'tendr-twist',
  tendrGlow    : 'tendr-glow',
  // veldt
  veldScale   : 'veld-scale',
  veldSway    : 'veld-sway',
  veldPalette : 'veld-palette',
  // akari
  akariDensity : 'akari-density',
  akariWarmth  : 'akari-warmth',
  akariDrift   : 'akari-drift',

  // foundry
  foundryRank   : 'foundry-rank',
  foundryPatina : 'foundry-patina',
  foundryGlow   : 'foundry-glow',

  // heliostat
  heliostFormation : 'heliost-formation',
  heliostPrecision : 'heliost-precision',
  heliostGlare     : 'heliost-glare',

  // opal
  opalForm    : 'opal-form',
  opalFire    : 'opal-fire',
  opalShimmer : 'opal-shimmer',

  // datastream
  datastreamPanels     : 'datastream-panels',
  datastreamDescent    : 'datastream-descent',
  datastreamDistortion : 'datastream-distortion',
  // umbra
  umbraHeight  : 'umbra-height',
  umbraScatter : 'umbra-scatter',
  umbraShadow  : 'umbra-shadow',
  canopyCurl   : 'canopy-curl',
  canopyChop   : 'canopy-chop',
  canopyShadow : 'canopy-shadow',
  skeinCount   : 'skein-count',
  skeinOrder   : 'skein-order',
  skeinCamera  : 'skein-camera',
  flipdotGrid  : 'flipdot-grid',
  flipdotCurve : 'flipdot-curve',
  flipdotSnap  : 'flipdot-snap',
  flipdotCamera: 'flipdot-camera',
  ditherForm    : 'dither-form',
  ditherCell    : 'dither-cell',
  ditherWarp    : 'dither-warp',
  ditherFeedback: 'dither-feedback',
  reliquaryLayers: 'reliquary-layers',
  reliquaryWarp  : 'reliquary-warp',
  reliquaryCamera: 'reliquary-camera',
  lidarDensity: 'lidar-density',
  lidarRelief : 'lidar-relief',
  lidarPersist: 'lidar-persist',
  lidarVantage: 'lidar-vantage',
  vesselTurns : 'vessel-turns',
  vesselSway  : 'vessel-sway',
  vesselCamera: 'vessel-camera',
  vesselWarmth: 'vessel-warmth',
  vaultProfile: 'vault-profile',
  vaultPace   : 'vault-pace',
  vaultWarmth : 'vault-warmth',
  pleatCrease : 'pleat-crease',
  pleatDepth  : 'pleat-depth',
  pleatCamera : 'pleat-camera',
  endlessFacets    : 'endless-facets',
  endlessColonnade : 'endless-colonnade',
  endlessTwist     : 'endless-twist',
  endlessClimb     : 'endless-climb',
};

type MidiStatus = 'unsupported' | 'denied' | 'no-devices' | 'connected';

let midiAccess: MIDIAccess | null = null;
let status: MidiStatus = 'unsupported';
let mappings: MidiMappings = {};
// reverse map: "channel:cc" → configKey
let reverseMap: Map<string, keyof Config> = new Map();

interface MappingModeState {
  configKey: keyof Config;
  resolve: (mapping: MidiMapping) => void;
  reject: (reason?: unknown) => void;
}
let mappingMode: MappingModeState | null = null;

const changeListeners: Set<() => void> = new Set();

function notifyListeners(): void {
  for (const fn of changeListeners) fn();
}

function buildReverseMap(): void {
  reverseMap = new Map();
  for (const [key, mapping] of Object.entries(mappings) as [keyof Config, MidiMapping][]) {
    if (mapping) {
      reverseMap.set(`${mapping.channel}:${mapping.cc}`, key);
    }
  }
}

function persistMappings(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(mappings));
  } catch {
    // localStorage unavailable
  }
}

function loadMappings(): void {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      mappings = JSON.parse(raw) as MidiMappings;
      buildReverseMap();
    }
  } catch {
    mappings = {};
  }
}

function handleMidiMessage(event: MIDIMessageEvent): void {
  const data = event.data;
  if (!data || data.length < 3) return;

  const statusByte = data[0];
  // Only handle CC messages (0xB0– 0xBF)
  if ((statusByte & 0xf0) !== 0xb0) return;

  const channel = (statusByte & 0x0f) + 1;
  const cc = data[1];
  const value = data[2];

  if (mappingMode) {
    // Save the mapping
    const { configKey, resolve } = mappingMode;
    mappingMode = null;
    const newMapping: MidiMapping = { channel, cc };
    mappings[configKey] = newMapping;
    buildReverseMap();
    persistMappings();
    notifyListeners();
    resolve(newMapping);
    return;
  }

  // Look up configKey in reverse map
  const key = `${channel}:${cc}`;
  const configKey = reverseMap.get(key);
  if (!configKey) return;

  const sliderId = CONFIG_TO_SLIDER[configKey];
  if (!sliderId) return;

  const slider = document.getElementById(sliderId) as HTMLInputElement | null;
  if (!slider) return;

  const min = parseFloat(slider.min) || 0;
  const max = parseFloat(slider.max) || 1;
  const mapped = min + (value / 127) * (max - min);

  slider.value = String(mapped);
  slider.dispatchEvent(new Event('input', { bubbles: true }));
}

function attachToAllInputs(): void {
  if (!midiAccess) return;
  for (const input of midiAccess.inputs.values()) {
    input.onmidimessage = handleMidiMessage;
  }
  updateStatus();
}

function updateStatus(): void {
  if (!midiAccess) return;
  const prev = status;
  status = midiAccess.inputs.size > 0 ? 'connected' : 'no-devices';
  if (prev !== status) notifyListeners();
}

export async function initMidi(): Promise<boolean> {
  loadMappings();

  if (!navigator.requestMIDIAccess) {
    status = 'unsupported';
    return false;
  }

  try {
    midiAccess = await navigator.requestMIDIAccess();
    attachToAllInputs();
    midiAccess.onstatechange = () => {
      attachToAllInputs();
    };
    return true;
  } catch {
    status = 'denied';
    return false;
  }
}

export function getMidiStatus(): MidiStatus {
  return status;
}

export function getMappings(): Readonly<MidiMappings> {
  return mappings;
}

export function startMappingMode(configKey: keyof Config): Promise<MidiMapping> {
  // Cancel any existing mapping mode
  if (mappingMode) {
    mappingMode.reject(new Error('Cancelled'));
    mappingMode = null;
  }

  return new Promise<MidiMapping>((resolve, reject) => {
    mappingMode = { configKey, resolve, reject };
  });
}

export function cancelMappingMode(): void {
  if (mappingMode) {
    mappingMode.reject(new Error('Cancelled'));
    mappingMode = null;
  }
}

export function getActiveMappingKey(): keyof Config | null {
  return mappingMode ? mappingMode.configKey : null;
}

export function clearMapping(configKey: keyof Config): void {
  delete mappings[configKey];
  buildReverseMap();
  persistMappings();
  notifyListeners();
}

export function clearAllMappings(): void {
  mappings = {};
  reverseMap = new Map();
  persistMappings();
  notifyListeners();
}

export function onMappingsChange(fn: () => void): () => void {
  changeListeners.add(fn);
  return () => changeListeners.delete(fn);
}
