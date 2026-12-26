export type Point = { x: number; y: number };
export type Rect = { x: number; y: number; w: number; h: number };

export type Landmark = { x: number; y: number; z: number };

/** What detection looks at: the camera itself, or a copy sent to the worker. */
export type Picture = HTMLVideoElement | ImageBitmap;

/** A hand as the model reports it, for one camera frame. */
export type DetectedHand = {
  landmarks: Landmark[];
  worldLandmarks?: Landmark[];
  confidence: number;
};

export type PinchKind = 'idle' | 'pinching' | 'holding';

/** A hand followed from frame to frame, with smoothed landmarks. */
export type Hand = DetectedHand & {
  /** Stays the same for as long as the hand is in view. */
  id: number;
  pinch: PinchKind;
};

export type PlayerId = 'p1' | 'p2';

export type PlayerHands = {
  left: Hand | null;
  right: Hand | null;
};

export type Frame = {
  timestamp: number;
  fps: number;
  players: Record<PlayerId, PlayerHands>;
};

export type PieceId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export const LM = {
  WRIST: 0,
  THUMB_TIP: 4,
  INDEX_BASE: 5,
  INDEX_TIP: 8,
  MIDDLE_BASE: 9,
  PINKY_BASE: 17
} as const;
