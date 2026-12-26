/**
 * URLs of the tracking engine and its hand and face models. Shared by the page (which loads
 * them) and the service worker (which caches them), so both must use exactly
 * the same strings.
 *
 * The version query lets these files be cached permanently. It must match the
 * pinned @mediapipe/tasks-vision version; a unit test checks it against
 * static/mediapipe/.version.
 */
export const MEDIAPIPE_VERSION = '0.10.35';

const versioned = (path: string) => `${path}?v=${MEDIAPIPE_VERSION}`;

export const WASM_BASE = '/mediapipe/wasm';
export const MODEL_URL = versioned('/mediapipe/hand_landmarker.task');
export const FACE_MODEL_URL = versioned('/mediapipe/face_landmarker.task');

/** Full address of a file on this site. An inlined worker can't resolve a bare path. */
export const siteUrl = (path: string) =>
  typeof location === 'undefined' ? path : location.origin + path;

/** Add the cache-busting version to the paths FilesetResolver picked. */
export function versionFileset<T extends { wasmLoaderPath: string; wasmBinaryPath: string }>(
  fileset: T
): T {
  return {
    ...fileset,
    wasmLoaderPath: versioned(fileset.wasmLoaderPath),
    wasmBinaryPath: versioned(fileset.wasmBinaryPath)
  };
}

/**
 * What a modern browser needs for offline tracking. The non-SIMD build is left
 * out on purpose: only very old browsers use it, and it is another 10 MB. Those
 * browsers still get it cached when they fetch it.
 */
export const TRACKER_ASSETS = [
  versioned(`${WASM_BASE}/vision_wasm_internal.js`),
  versioned(`${WASM_BASE}/vision_wasm_internal.wasm`),
  MODEL_URL,
  FACE_MODEL_URL
];
