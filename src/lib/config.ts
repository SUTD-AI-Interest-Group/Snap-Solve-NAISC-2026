// Tunable constants for the highlights feature. Kept here so smoke-test
// adjustments don't require digging into individual modules.
export const HIGHLIGHTS_CONFIG = {
  /** How far back frames are kept when nothing has happened. */
  windowMs: 120_000,
  /** Frames per second, both captured and in the finished GIF. */
  captureFps: 10,
  /** How long a GIF rests on its last frame before looping. */
  lastFrameMs: 100,
  /** Big enough to fill the screen in the recap without looking blurry. */
  frameWidth: 640,
  jpegQuality: 0.8,
  /** Each clip runs from `clipBeforeMs` before its moment to `clipAfterMs` after. */
  clipBeforeMs: 7000,
  clipAfterMs: 3000,
  /** The win is centred instead, because the reaction comes after the last piece. */
  winBeforeMs: 5000,
  winAfterMs: 5000,
  maxHighlightsPerGame: 3,
  /**
   * Moments whose frames are protected while the game runs. More than we ship,
   * so a later moment that reshuffles the ranking still finds its frames.
   */
  maxPinnedMoments: 6,
  streakMinSwaps: 3,
  streakWindowMs: 5000,
  /** Shortest gap between face checks; slower devices check less often. */
  faceIntervalMs: 200,
  /** Rest at least this many times as long as a face check took: about 10% of the time. */
  faceRestFactor: 10
} as const;

/** How long after a game its clips can be downloaded. */
export const REEL_LIFETIME_MS = 24 * 60 * 60 * 1000;
/** How long after a game this device may still hold footage the players don't need. */
export const LEFTOVER_LIFETIME_MS = 10 * 60 * 1000;
/** Largest GIF the upload endpoint will accept. */
export const MAX_GIF_BYTES = 25 * 1024 * 1024;
