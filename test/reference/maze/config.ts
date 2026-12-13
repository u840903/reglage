// @ts-nocheck
// biome-ignore-all lint: frozen copy of the maze's story.js
// Frozen reference: the maze's src/flow/config.js (creations/001-maze), copied 2026-12-13.
// Edits to the original, and nothing else: (1) these header lines, with @ts-nocheck and
// the Biome suppression; (3) `biome format --write`.
// No logic changes.
// Tuning for the particle flow. Units: point spacing of the maze (about a corridor's length), seconds.

export const SPEED = 1.15; // corridor lengths per second
export const TUBE = 0.5; // half a corridor's width
export const FOLLOW = 3; // how fast a particle eases back into its lane after a junction or a kick (per second)
export const CAP = 1; // how deep particles go into a dead end's round end (in half widths)
export const REBELS = 0; // share of particles that don't care where the exit is
export const NOISE = 0; // base jitter
export const BIAS = 2; // weight of a branch that leads toward the exit (others weigh 1)
// Organic motion
export const WANDER = 0; // how much particles weave across the corridor
export const DRIFT = 0; // how far a lane slides across the corridor (0..1)
export const HESITATE = 0; // 0 = constant speed, 1 = particles slow almost to a stop now and then
export const FLOW = 4; // strength of the shared swirling flow field
export const DOUBT = 0; // chance per second of turning back mid-corridor
export const SETTLE = 6; // corridor lengths of travel the flow runs before it is first shown
export const SETTLE_MAX = 30; // at most this many seconds of it
export const BRIGHTNESS = 0.8; // per particle, additive (scaled down for large counts)
// Levels
// Where corridors cross, one goes over: brighter, and it hides and shades the one under.
export const SHADOW = 0.39; // how dark the shadow of what is above is on the flow below
export const BRIDGE_BOOST = 0.15; // extra brightness where a corridor goes over another
export const BRIDGE_COVER = 1; // how much a bridge hides what passes under it
export const LIGHT_X = -0.14; // shadow offset per level, across (negative: light from the right)
export const LIGHT_Y = -0.01; // shadow offset per level, down (light from the top)
// Visual style
export const WORM = 0.76; // corridors wriggling like worms: how far they sway, in tube widths (0: still; the story builds up to it and back)
export const WORM_SPEED = 2; // how fast the wriggle travels along a corridor (radians of the wave per second)
export const WORM_LENGTH = 9.1;
export const WORM_Z = 1.5; // and rising and sinking (up: brighter, wider, lifted off its shadow; 0: flat; the story builds up to it and back) // the wriggle's wavelength along a corridor (point spacings)
export const STREAK = 0.21; // tail length in seconds of motion (fast = long, slow = dot)
export const STREAK_GAIN = 0.3; // brightness of the tails
export const STREAK_SEGMENTS = 14; // pieces a tail is drawn in, so it can curve along the path
export const STREAK_SHARE = 0.4; // share of particles that draw a tail (0: none, plain dots)
export const BREATHE = 1.2; // flicker of churning particles
export const BLOOM = 0.4; // glow strength
export const BLOOM_THRESHOLD = 0.7; // density above which things glow
export const HAZE = 0.1; // the tunnels' light spilling onto the walls (0 = plain black walls)
export const HAZE_PASSES = 3; // how far it spreads (blur passes at 1/16 resolution)
export const EXPOSURE = 2.4; // tone map exposure
// Colour
export const HUE_PERIOD = 165; // corridor lengths along the way to the exit for one full rainbow
export const HUE_DRIFT = 0; // corridor lengths per second the colours flow toward the exit
export const HUE_JITTER = 0.31; // per-particle hue variation (sparkle)
export const SATURATION = 0; // 0 = white, 1 = full rainbow
export const GLITCH = 0; // how hard the picture glitches right now (the story drives it)
export const GLITCH_SEED = 0; // which glitch (each looks different)
export const GLITCHES = 1; // story: how many glitches (0: none, 2: twice as many)
export const REVEAL = 1; // share of the particles shown (the story fades them in and out with it)
export const COLOR_GAIN = 1.6; // extra brightness: coloured light is dimmer than white
export const LIGHT_AREA = 800000; // canvas pixels² of open maze at which brightness is as set (bigger: brighter)
export const LIGHT_SCALE = 0.5; // how strongly brightness follows that area (1 = in proportion)
export const SCENE_DENSITY = 1.25; // particle-buffer texels per CSS pixel (1 = a quarter of the work on 2× screens)
export const TEX_W = 1024; // state texture width
export const FLOW_RES = 4; // flow-field texels per unit

// Sound statistics
export const STATS_BANDS = 8; // bands of the maze, left to right (for stereo)
export const STATS_SAMPLE = 65536; // particles sampled per measurement
export const STATS_EVERY = 6; // frames between measurements

// Sound
export const VOLUME = 0.6; // overall loudness
export const MAX_CRACKLE = 35; // static crackles per second at the busiest
export const MAX_STARS = 3; // stars per second at the busiest exit
export const SOUND_CEILING = 3200; // Hz: highs above this are softened

// Maze
export const JUMBLE = 1; // how often a corridor jumps past its neighbours, over and under others
export const JUMP = 5; // the longest jump, in point spacings
export const BRANCH = 0.7; // how bushy the maze grows (0: long winding corridors, 1: many short branches)
export const DENSITY = 4; // corridors per area (the blob keeps its size on screen; tubes get thinner)
export const VIEW_W = 0; // the view's shape, width part (with VIEW_H, such as 16 and 9); 0: fill the browser window
export const VIEW_H = 0; // the view's shape, height part
export const PHONE_MARGIN = 0; // phone view and Reels: margin at the left, as a share of the frame's width (0.083: 90 px of a 1080 px Reel; 0: the maze covers it all)
export const SAFE_TOP = 0.2; // margin at the top (0.2: 216 px), clear of Instagram's top bar
export const SAFE_BOTTOM = 0.37; // margin at the bottom (0.37: 400 px), clear of the caption, name and audio line
export const SAFE_RIGHT = 0.14; // margin at the right (0.14: 151 px), clear of the like / comment / share buttons
export const CURVE = 0.6; // how much corridors bend at forks (radians)
