import { detectFaces, initFaceLandmarker } from './faces';
import { detectHands, extendHandRange, initHandLandmarker } from './mediapipe';
import type { Picture } from './types';

/**
 * Everything the tracking engine does. It runs in a worker where the browser
 * allows it, and on the page otherwise; `tracking.ts` picks.
 */
export const engine = {
  loadHands: () => initHandLandmarker(),
  extendRange: () => extendHandRange(),
  loadFaces: () => initFaceLandmarker(),
  hands: async (picture: Picture, tMs: number) => detectHands(picture, tMs),
  faces: async (picture: Picture, tMs: number) => detectFaces(picture, tMs)
};

export type Engine = typeof engine;
export type EngineRequest = { id: number; job: keyof Engine; picture?: ImageBitmap; tMs?: number };
export type EngineReply = { id: number; value?: unknown; error?: string };
