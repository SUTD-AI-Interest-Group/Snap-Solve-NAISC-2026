# Snap & Solve

[![CI](https://github.com/SUTD-AI-Interest-Group/Snap-Solve-NAISC-2026/actions/workflows/ci.yml/badge.svg)](https://github.com/SUTD-AI-Interest-Group/Snap-Solve-NAISC-2026/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A 2-player, hand-tracked sliding-puzzle game for the SUTD AI student conference (NAISC). Players stand side-by-side at one laptop with one webcam, frame a "snip" of the camera view with two-handed pinch gestures, then race to reassemble that snip as a 3×3 sliding puzzle — also using pinch-and-drag.

## Screens

<p align="center">
  <img src="docs/screenshots/splash.png" alt="Snap & Solve title screen" width="32%" />
  <img src="docs/screenshots/player-setup.png" alt="Player nickname setup screen" width="32%" />
  <img src="docs/screenshots/tracking-check.png" alt="Live hand-tracking calibration screen" width="32%" />
</p>

From left to right: the title screen, player setup, and the live two-player hand-tracking check before each round.

Built with **Svelte 5 + SvelteKit 2 + TypeScript + Tailwind v4 + anime.js v4 + MediaPipe Tasks Vision**.

## Run

```bash
npm install
npm run dev      # http://localhost:5173
```

For production preview:

```bash
npm run build
npm run preview  # http://localhost:4173
```

## Test

```bash
npm test         # vitest unit tests for pure logic
npm run check    # svelte-kit sync (regenerates types) + svelte-check type check
npm run lint     # prettier --check + eslint
npm run format   # prettier --write
```

## Dev panel

Add `?dev` to the address (for example https://sutd-snap-solve.netlify.app/?dev) to get a panel that opens any screen directly. It works by touch and on deploy previews. Without `?dev` it never appears.

- **Back / Next** and the screen names jump between screens. "Hide" leaves only Back and Next in the corner.
- **Auto-play** plays both sides with simulated hands, from the hand check to the win.
- **Freeze** holds a hand-tracked screen still.
- **P1 wins / P2 wins / Time's up** end a solve.

Scores aren't saved while the panel is on. Jumping to "Game over" or "Final screen" shows made-up clips that aren't uploaded. A match that ends any other way makes and uploads real clips, as usual.

## Offline support

The game is an installable PWA. On iPad, open it in Safari and use Share → Add to Home Screen; on an Android tablet, use Chrome's menu → Install app.

A service worker caches everything the game needs, so later launches work fully offline. The app shell is cached first. The large files (MediaPipe WASM, tracking models, music) are cached once hand tracking has started, so leave the first visit open for about a minute. They live in a separate cache that survives deploys. When you update `@mediapipe/tasks-vision`, also update `MEDIAPIPE_VERSION` in `src/lib/vision/trackerAssets.ts` (a unit test checks this). When you replace a music track under the same file name, bump `LARGE_CACHE` in `src/service-worker.ts`. Verify with the "Offline boot" checklist in `docs/smoke-test.md` before the conference.

The "Offline" pill in the bottom-left of the screen is a network-status indicator (driven by `navigator.onLine`); it confirms the browser thinks it has no connectivity but doesn't itself verify that the SW is serving requests. Use DevTools → Application → Service Workers (and Cache Storage) for that.

## Project structure

See `CLAUDE.md` for the architecture overview (data flow, key invariants, phase state machine).

```
src/lib/
  vision/      # webcam, MediaPipe Hand Landmarker, smoothing, frame loop
  gesture/     # pinch detection, cursor, hand-to-player assignment (pure)
  game/        # state machine, board ops, snip math, slicer (pure)
  highlights/  # reaction detection, frame window, GIFs, upload
  server/      # Cloudflare R2 access (never sent to the browser)
  render/      # canvas drawing
  audio/       # SFX + music managers
  ui/          # Svelte components
  db/          # IndexedDB leaderboard
  dev/         # dev panel (?dev): scenes, simulated hands, sample clips
  components/  # shadcn-style UI primitives
```

## Smoke test

`docs/smoke-test.md` is the manual smoke-test checklist. Run it before each commit-to-main and before the conference.

## Audio

Audio files in `static/audio/` are real assets (no longer zero-byte placeholders). All are public-domain / CC0 — no attribution required, but credit is listed below for the curious.

| File                                  | Source                                                                                                     | License |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------- |
| `pinch.mp3` (click_005)               | [Kenney — Interface Sounds](https://kenney.nl/assets/interface-sounds)                                     | CC0     |
| `slide.mp3` (switch_007)              | Kenney — Interface Sounds                                                                                  | CC0     |
| `countdown-tick.mp3` (tick_002)       | Kenney — Interface Sounds                                                                                  | CC0     |
| `countdown-go.mp3` (confirmation_004) | Kenney — Interface Sounds                                                                                  | CC0     |
| `win-fanfare.mp3` (confirmation_002)  | Kenney — Interface Sounds                                                                                  | CC0     |
| `draw.mp3` (bong_001)                 | Kenney — Interface Sounds                                                                                  | CC0     |
| `timeup.mp3` (error_005)              | Kenney — Interface Sounds                                                                                  | CC0     |
| `gameplay-loop.mp3`                   | ["Chiptune Battle Music" by pmiller](https://opengameart.org/content/chiptune-battle-music) on OpenGameArt | CC0     |
| `lobby-loop.mp3`                      | same source, transcoded with `atempo=0.85, volume=-4dB` for a mellower lobby feel                          | CC0     |

The audio module gracefully no-ops on any missing or undecodable asset, so the game stays playable even with files removed.

To replace with new tracks, drop a new file at the same path. The interface looks them up by filename in `src/lib/audio/assets.ts`.

## Highlight clips

While a match is played, the game keeps the last two minutes as small frames (10 per second). MediaPipe's Face Landmarker finds each player and follows their face in a close-up, so it works from further away. It recognises eight reactions, measured against each player's own resting face: celebrating (arms up with a smile or open mouth), laughing, hands on head, surprise, frustration, winking, pouting and smiling. Each reaction protects the 10 seconds around it, so those frames survive when the window moves on. The winning move, streaks and lead changes count as moments too.

The best moments become 10-second GIFs in a background worker while the match is still going, and at most three are kept. When the game ends the moments play full screen, one after another, with the winning move last. They play from the recorded frames, so nobody waits for the GIFs to finish. Pixel-art stickers and a word pop up when each moment happens, such as a crown and sunglasses for the winner. Then the final screen appears, where the players scan a QR code to open a page with their clips. Without storage or internet, the clips can still be saved from the result screen. Settings are in `src/lib/config.ts`; detection thresholds are in `src/lib/highlights/expressions.ts`, and stickers are in `src/lib/render/drawStickers.ts`. Open the game with `?dev` to see live face scores while tuning.

### Clip storage (Cloudflare R2)

1. In the Cloudflare dashboard, create an R2 bucket. Keep it private. The live site uses `snap-solve-bucket`.
2. Create an R2 API token with **Object Read & Write** access to that bucket only.
3. In Netlify, add `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET` as environment variables, then redeploy: running deploys keep the old values. For local use, copy `.env.example` to `.env`.
4. In the bucket's **Settings → CORS Policy**, allow the game to upload:

```json
[
  {
    "AllowedOrigins": ["https://sutd-snap-solve.netlify.app", "http://localhost:4173"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```

Add a deploy preview's address to `AllowedOrigins` to test uploads there.

Clips can be downloaded for 24 hours after the game. The links stop working then, and a scheduled Netlify function (`netlify/functions/delete-expired-clips.mjs`) deletes the files within the next hour. It only runs on the published site, so also add an object lifecycle rule to the bucket that deletes `reels/` after 1 day. Cloudflare can take another day to act on that rule, which is why it is only the fallback.

On the device, frames and unused clips are released once the final clips are made. 10 minutes after the game, anything left is dropped, including previews of uploaded clips. Clips that couldn't be uploaded stay until the players leave the result screen, for at most 24 hours. The times are in `src/lib/config.ts`.

## Deploy

Push to GitHub and connect the repo on Netlify. The game itself is prerendered; `@sveltejs/adapter-netlify` turns the clip upload endpoint and the clip page into a Netlify function.

## Acknowledgements

- Hand and face tracking: [@mediapipe/tasks-vision](https://github.com/google-ai-edge/mediapipe) — Apache 2.0. WASM and the `hand_landmarker.task` and `face_landmarker.task` models are self-hosted under `static/mediapipe/` for offline boot.
- Highlights: [gifenc](https://github.com/mattdesl/gifenc) (MIT), [qrcode](https://github.com/soldair/node-qrcode) (MIT), [aws4fetch](https://github.com/mhart/aws4fetch) (MIT).
- See "Audio" section for SFX/music attribution.

## Backlog (KIV)

Tracked here, not blocking the conference demo:

- Snip preview on the result screen (show the captured snip next to the final board).
- Move the remaining tunable constants into `src/lib/config.ts`.
- Admin keyboard shortcut to skip phases for booth troubleshooting.
