import type { FacePoint } from '$lib/highlights/faceLog';
import type { HighlightKind } from '$lib/highlights/selector';
import type { PlayerId } from '$lib/vision/types';
import {
  LETTER_HEIGHT,
  SPRITES,
  drawSprite,
  drawWord,
  wordWidth,
  type Context2D,
  type Sprite
} from './pixelArt';
import { CANVAS_COLORS } from './theme';

/** What to draw over one frame of a clip. */
export type Overlay = {
  kind: HighlightKind;
  player: PlayerId;
  /** Time since the moment began; nothing is drawn before it. */
  ageMs: number;
  /** Null if the player's face wasn't seen around this frame. */
  face: FacePoint | null;
};

/** The canvas width in sticker pixels, which keeps them chunky at any size. */
const PIXELS_ACROSS = 128;

/** Stickers keep at least this far apart, in sticker pixels, so they don't cover a small face. */
const MIN_SPREAD = 22;

/** The puzzles are in the bottom corners, and the recap's buttons along the top. */
const TOP = 0.13;
const BOTTOM = 0.62;

const { p1, p2, yellow, green, cream } = CANVAS_COLORS;
const PARTY = [p1, yellow, p2, green, cream];

export const WORDS: Record<HighlightKind, string> = {
  winning: 'WINNER!',
  celebration: 'HYPE!',
  laugh: 'HAHAHA!',
  handsOnHead: 'NOOO!',
  surprise: 'WOW!?',
  frustrated: 'GRRR!',
  wink: 'WINK!',
  pout: 'HMPH!',
  smile: 'YAY!',
  streak: 'COMBO!',
  comeback: 'OVERTAKE!'
};

type Scene = {
  ctx: Context2D;
  width: number;
  height: number;
  /** Size of one sticker pixel. */
  cell: number;
  ageMs: number;
  /** The head, in canvas pixels. A guess if the face wasn't seen. */
  head: { x: number; y: number; w: number; top: number };
  /** The head's width, or more if it is small: what stickers around it are spaced by. */
  spread: number;
  face: FacePoint | null;
};

/** Draw a moment's pixel stickers and word over a frame. */
export function drawStickers(ctx: Context2D, { kind, player, ageMs, face }: Overlay): void {
  if (ageMs < 0) return;
  const { width, height } = ctx.canvas;
  const cell = Math.max(1, Math.round(width / PIXELS_ACROSS));
  const head = face
    ? { x: face.x * width, y: face.y * height, w: face.size * width, top: face.top.y * height }
    : {
        x: width * (player === 'p1' ? 0.25 : 0.75),
        y: height * 0.4,
        w: width * 0.14,
        top: height * 0.28
      };
  const spread = Math.max(head.w, MIN_SPREAD * cell);
  const scene: Scene = { ctx, width, height, cell, ageMs, head, spread, face };
  ctx.save();
  DRAW[kind](scene);
  const crownRoom = kind === 'winning' ? SPRITES.crown.length * cell : 0;
  word(scene, WORDS[kind], player === 'p1' ? [p1, yellow] : [p2, cream], crownRoom);
  ctx.restore();
}

const DRAW: Record<HighlightKind, (s: Scene) => void> = {
  winning: (s) => {
    confetti(s, 0, 1);
    if (!s.face) return;
    dropOnHead(s);
  },
  celebration: (s) => {
    const middle = s.head.x / s.width;
    confetti(s, middle - 0.25, middle + 0.25);
    burst(s, SPRITES.star, 5);
  },
  laugh: (s) => spray(s, SPRITES.drop),
  handsOnHead: (s) => {
    shockLines(s);
    spray(s, SPRITES.drop);
  },
  surprise: (s) => {
    shockLines(s);
    burst(s, SPRITES.star, 6);
  },
  frustrated: (s) => {
    const { ctx, cell, head, spread, ageMs } = s;
    // Throbs, like the vein on a cartoon forehead.
    const size = cell * (Math.floor(ageMs / 200) % 2 ? 1.5 : 1);
    drawSprite(ctx, SPRITES.anger, head.x + spread * 0.7, head.top, Math.round(size));
    rise(s, SPRITES.puff, 0.8, 4);
  },
  wink: (s) => {
    rise(s, SPRITES.heart, 0.8, 4);
    twinkle(s, 2);
  },
  pout: (s) => rise(s, SPRITES.heart, 0.75, 5),
  smile: (s) => twinkle(s, 6),
  streak: (s) => {
    const { ctx, cell, head, spread, ageMs } = s;
    for (let i = 0; i < 6; i++) {
      const side = i % 2 ? 1 : -1;
      const step = Math.floor(i / 2);
      const flicker = Math.floor(ageMs / 100 + i) % 2;
      const x = head.x + side * (spread * 0.75 + step * 9 * cell);
      const y = head.y + (step * 4 - flicker * 2) * cell;
      if (ageMs > step * 120) drawSprite(ctx, SPRITES.flame, x, y, cell);
    }
  },
  comeback: (s) => rise(s, SPRITES.arrow, 0.85, 6)
};

/** The same "random" number from 0 to 1 every time, so stickers don't jump between frames. */
function pick(n: number): number {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
}

/** Move in whole sticker pixels. */
const snap = (v: number, cell: number) => Math.round(v / cell) * cell;

/** The word goes above the head, moved as needed to stay on screen. */
function word(s: Scene, text: string, fills: string[], gap: number): void {
  const { ctx, cell, width, height, head, ageMs } = s;
  const w = wordWidth(text) * cell;
  const margin = cell * 3;
  const x = clamp(head.x - w / 2, margin, width - w - margin);
  const y = Math.max(height * TOP, head.top - gap - (LETTER_HEIGHT + 6) * cell);
  drawWord(ctx, text, snap(x, cell), snap(y, cell), cell, fills, ageMs);
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** Sunglasses slide down onto the eyes and a crown lands on the head. */
function dropOnHead({ ctx, face, width, height, cell, ageMs, head }: Scene): void {
  const [a, b] = face!.eyes.map((p) => ({ x: p.x * width, y: p.y * height }));
  const eyes = Math.hypot(b.x - a.x, b.y - a.y);
  const slope = (b.y - a.y) / Math.max(1, b.x - a.x);
  const pixel = Math.max(1, Math.round((eyes * 1.45) / SPRITES.sunglasses[0].length));
  const fall = (startMs: number, ms: number) => 1 - clamp((ageMs - startMs) / ms, 0, 1);
  const from = head.top - height * TOP;
  if (ageMs > 200) {
    const y = (a.y + b.y) / 2 + pixel - fall(200, 700) * Math.max(from, head.w);
    drawSprite(ctx, SPRITES.sunglasses, (a.x + b.x) / 2, y, pixel, slope);
  }
  if (ageMs > 900) {
    const size = Math.max(cell, Math.round((head.w * 0.7) / SPRITES.crown[0].length));
    const y = head.top - (SPRITES.crown.length / 2 - 1) * size - fall(900, 400) * head.w;
    drawSprite(ctx, SPRITES.crown, face!.top.x * width, y, size, slope);
  }
}

/** Falls between two positions across the picture, given as fractions of its width. */
function confetti({ ctx, width, height, cell, ageMs }: Scene, from: number, to: number): void {
  const pieces = Math.round(60 * (to - from));
  for (let i = 0; i < pieces; i++) {
    const age = ageMs - pick(i) * 1200;
    if (age < 0) continue;
    const x = (from + pick(i + 100) * (to - from)) * width + Math.sin(age / 300 + i) * cell * 3;
    const y = ((age / 2200) * (0.7 + pick(i + 200) * 0.6)) % 1;
    const flat = Math.floor(age / 150 + i) % 2;
    ctx.fillStyle = PARTY[i % PARTY.length];
    ctx.fillRect(
      snap(x, cell),
      snap(y * height * BOTTOM, cell),
      cell * (flat ? 2 : 1),
      cell * (flat ? 1 : 2)
    );
  }
}

/** Stickers fly out from behind the head, again and again. */
function burst({ ctx, cell, head, spread, ageMs }: Scene, sprite: Sprite, count: number): void {
  for (let i = 0; i < count; i++) {
    const t = ((ageMs + i * 40) % 1200) / 1200;
    const angle = Math.PI * (1.05 + (0.9 * i) / (count - 1));
    const reach = spread * (0.75 + t * 0.7);
    const x = head.x + Math.cos(angle) * reach * 1.1;
    const y = head.y + Math.sin(angle) * reach;
    if (t < 0.85) drawSprite(ctx, sprite, snap(x, cell), snap(y, cell), cell);
  }
}

/** Drops leap off both sides of the head and fall. */
function spray({ ctx, cell, head, spread, ageMs }: Scene, sprite: Sprite): void {
  for (let i = 0; i < 8; i++) {
    const age = ageMs - i * 110;
    if (age < 0) continue;
    const t = (age % 900) / 900;
    const side = i % 2 ? 1 : -1;
    const x = head.x + side * spread * (0.6 + t * (0.5 + pick(i) * 0.5));
    const y = head.y - spread * (0.2 + (1.6 + pick(i + 50)) * t * (1 - t) - t * 0.4);
    drawSprite(ctx, sprite, snap(x, cell), snap(y, cell), cell);
  }
}

/** Stickers float up beside the head, `apart` face widths from its middle. */
function rise(
  { ctx, cell, head, spread, ageMs }: Scene,
  sprite: Sprite,
  apart: number,
  count: number
) {
  for (let i = 0; i < count; i++) {
    const age = ageMs - i * 180;
    if (age < 0) continue;
    const t = (age % 1400) / 1400;
    const side = i % 2 ? 1 : -1;
    const x = head.x + side * spread * (apart + pick(i) * 0.4) + Math.sin(age / 200) * cell * 2;
    const y = head.y + spread * (0.5 - t * 1.4);
    drawSprite(ctx, sprite, snap(x, cell), snap(y, cell), cell);
  }
}

/** Sparkles blink on and off around the head. */
function twinkle({ ctx, cell, head, spread, ageMs }: Scene, count: number): void {
  for (let i = 0; i < count; i++) {
    const beat = Math.floor(ageMs / 100 + i * 2) % 7;
    if (beat > 4 || ageMs < i * 80) continue;
    const angle = Math.PI * (1 + i / Math.max(1, count - 1));
    const x = head.x + Math.cos(angle) * spread * 0.95;
    const y = head.y + Math.sin(angle) * spread * 0.8;
    const size = beat === 2 ? cell * 2 : cell;
    drawSprite(ctx, SPRITES.sparkle, snap(x, cell), snap(y, cell), size);
  }
}

/** Comic-book lines around the head. */
function shockLines({ ctx, cell, head, spread, ageMs }: Scene): void {
  if (ageMs > 1200 && Math.floor(ageMs / 200) % 2) return;
  for (let i = 0; i < 10; i++) {
    const angle = Math.PI * (0.95 + (1.1 * i) / 9);
    for (let step = 0; step < 6; step++) {
      const reach = spread * 0.85 + step * cell;
      const x = snap(head.x + Math.cos(angle) * reach, cell);
      const y = snap(head.y + Math.sin(angle) * reach * 1.1, cell);
      ctx.fillStyle = step === 5 ? CANVAS_COLORS.ink : yellow;
      ctx.fillRect(x, y, cell, cell);
    }
  }
}
