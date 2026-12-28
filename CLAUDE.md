# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

**Snap & Solve** — a 2-player, hand-tracked sliding-puzzle game for the SUTD AI student conference (NAISC). Two players stand at one laptop, frame a "snip" of the webcam feed using two-handed pinch gestures, then race to reassemble their snip as a 3×3 sliding puzzle using drag-and-swap pinch gestures.

Stack: **Svelte 5 + SvelteKit 2 + TypeScript + Tailwind v4 + anime.js v4 + MediaPipe Tasks Vision**

## Commands

```bash
npm run dev          # dev server at http://localhost:5173
npm run build        # production build
npm run preview      # preview production build at http://localhost:4173
npm run check        # svelte-kit sync + svelte-check type check
npm test             # vitest unit tests (pure logic only)
npm run test:watch   # vitest in watch mode
```

Run a single test file: `npx vitest run tests/unit/board.test.ts`

Run smoke tests manually before committing to main — see `docs/smoke-test.md`.

## Architecture

### Data flow

```
webcam → frameLoop ⇄ MediaPipe (worker)
            ↓
      gesture layer → game tick → canvas render
                                        ↓
                                 Svelte UI overlay
```

**`src/lib/vision/`** — I/O layer. `webcam.ts` opens the camera, `mediapipe.ts` runs the Hand Landmarker WASM model on each half of the picture separately (`sides.ts`) once both trackers are in, which doubles its range, `oneEuro.ts` smooths landmark jitter. `tracking.ts` is what the page calls: it runs `mediapipe.ts` and `faces.ts` in `tracking.worker.ts`, or on the page in browsers that can't (Safari before 17). `frameLoop.ts` is the rAF loop: it asks for hands without waiting for them, **mirrors x at source** (`x = 1 - lm.x`) so all downstream code operates in screen-space (left of screen = low x), follows and smooths each hand (`HandTracker`), assigns hands to players, and calls `onFrame` for each new camera frame or hand position (not per display refresh).

**`src/lib/gesture/`** — Pure hand-geometry functions. `assign.ts` splits detected hands into p1 (wristX < 0.5) and p2 (wristX ≥ 0.5). `pinch.ts` tracks a pinch state machine (idle → pinching → holding). `handTracker.ts` gives each hand a stable id, smooths it, owns its pinch state, and keeps it through 200 ms dropouts. `solveHand.ts` picks the one hand a player solves with. `cursor.ts` derives the cursor point from the hand.

**`src/lib/game/`** — Pure game logic (no DOM, no side effects). `state.ts` defines the `GameState` discriminated union and all event/gesture types. `tick.ts` is the main reducer: `tick(state, event, gestures) → { state, events }`, where `events` are moments for the highlights. `board.ts` manages the 3×3 `Board` (cells, correctCount, drag state). `snip.ts` handles rect geometry. `slicer.ts` cuts an `ImageBitmap` into 9 pieces.

**`src/lib/highlights/`** — Match clips. `session.ts` records one match: it owns the match clock, checks faces (`src/lib/vision/faces.ts`), and keeps small JPEG frames in a sliding window (`frameWindow.ts`). `faceLog.ts` works out each player's face and pose and remembers where faces were, `expressions.ts` turns that into events, `selector.ts` picks the best windows, and `clipMaker.ts` has `gif.worker.ts` encode them during play, slowly on purpose so tracking stays smooth. `pipeline.svelte.ts` finishes the set when the game ends, `HighlightReel.svelte` plays the moments straight from their frames before the final screen (it never waits for GIFs), and `uploader.ts` sends them to R2 through links signed by `src/routes/api/highlights`. `/highlights/[id]` is the page the QR code opens.

**`src/lib/render/`** — Canvas drawing functions. All drawing goes through `App.svelte`'s single `<canvas>` overlay. `drawPuzzle.ts` renders boards; `drawCursor.ts` renders per-player pointers; `drawSnipRect.ts` renders the framing overlay. `drawStickers.ts` (sprites in `pixelArt.ts`) puts pixel stickers on highlight frames, in both the recap and `gif.worker.ts`.

**`src/lib/ui/App.svelte`** — The root component. It owns the webcam/MediaPipe init lifecycle, the frame loop callback, snip capture (`maybeCaptureLockedSnips`), audio reactions, and the canvas draw call. All other UI components are stateless overlays that read from the global store.

**`src/lib/dev/`** — The dev panel behind `?dev` (`DevPanel.svelte`). `scenes.ts` builds the state each screen starts in; add new screens there. `autoplay.ts` simulates hands as gestures for `tick()`. Leaderboard scores aren't saved while it is on.

**`src/lib/store.svelte.ts`** — Four Svelte 5 `$state` boxes: `game` (the full `GameState`), `muted`, `paused`, `leaderboard`. Updated directly from `App.svelte` on each tick.

**`src/routes/+page.svelte`** — Decides between the game and `PhoneSplash.svelte`. Phones (see `src/lib/device.ts`) never mount `App`, because mounting it opens the camera.

### Game phases (state machine)

`splash → nicknames → trackingCheck → snip → countdown → solve → result`

- **trackingCheck**: waits for both players to show 2 hands for 2 s, then a 3 s auto-countdown.
- **snip**: each player holds both pinches for 1.5 s to lock a rect; once both are locked, snip capture fires.
- **countdown**: 5 s preview of captured snips; boards are scrambled as countdown ends.
- **solve**: drag-and-swap mechanic. `applyPlayerHoldWithSignal` in `tick.ts` tracks which piece is held and swaps on release. 5-minute timer; first to `correctCount === 9` wins.
- **result**: winner declared; rematch returns to `trackingCheck`, new players returns to `nicknames`.

### Key invariants

- **Mirroring happens once**, in `frameLoop.ts`. Snip capture in `App.svelte` un-mirrors back to video coords when reading pixels (`unmirror()` helper).
- Pinches are measured on unsmoothed landmarks with the video's aspect ratio. Smoothing them first delays every pinch and release.
- **`tick()` is pure**. Never call side-effecting code (audio, canvas, IndexedDB) inside it.
- In solve phase, `App.svelte` collapses each player to a single hand (`pickSolveHand` in `src/lib/gesture/solveHand.ts`) before passing gestures to `tick()` — gesture logic always uses the `left` slot.
- The canvas is shaped by `fitStage()` (`src/lib/render/stage.ts`) to stay close to the video's aspect ratio, so normalized video coordinates map straight onto it. Don't size the canvas to the viewport directly.
- Touch covers menus, pause and setup only; snipping and solving are hand-tracked. Hand-tracked phases (`isHandsPhase`) freeze while a tablet is upright.
- Leaderboard uses **IndexedDB** (`src/lib/db/leaderboard.ts`), not localStorage.
- The tracker loads in parallel with the camera prompt; the frame loop runs before it is ready, and `findHands` returns `[]` until then. Don't put anything slow ahead of `loadTracking` in `App.svelte`'s `init()`.
- Detection never runs on the page's main thread when a worker is possible: each one waits for the GPU, which froze the whole screen. Don't `await` it in the frame loop.
- A second tracker (`extendRange`) loads right after; until then the first covers the whole picture at a shorter range.
- Tracker URLs come only from `src/lib/vision/trackerAssets.ts`, shared by the page and `src/service-worker.ts`.
- The face model loads only after both hand trackers, and highlights must never slow or break the game: face checks are throttled by their own cost.
- The face model misses small faces, so `faceSeeker.ts` searches each side and then follows the player in a close-up. Don't give it the whole picture.
- Stickers are drawn on finished frames, never while filming, because a moment's kind isn't known yet. `drawStickers.ts` runs in a worker too: no DOM, no fonts.
- Highlight timestamps use `HighlightSession.clockMs`, not `performance.now()`, so pauses don't appear in clips.
- Clips expire 24 hours after the game, worked out from the time in the reel id. Leftover footage on the device goes after 10 minutes. Both run on real time, not the match clock.
- R2 credentials are read only in `src/lib/server/`. Never expose them through a `PUBLIC_` variable.
- Audio (`src/lib/audio/`) degrades gracefully — missing files are silently skipped.
