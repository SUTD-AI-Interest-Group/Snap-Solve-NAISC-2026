# Snap & Solve — Manual Smoke Test

Run before each commit-to-main and before the conference. Browser: Chrome (latest).

## Setup

1. `npm install`
2. `npm run dev`
3. Open `http://localhost:5173` in Chrome.

## Checklist

1. [ ] Webcam permission prompt appears; grant.
2. [ ] Splash renders with bouncing colored letters and a working "Press SPACE or click" button.
3. [ ] Nicknames: both fields accept 1–12 chars; "Let's go!" disabled until both are filled; Enter submits.
4. [ ] Tracking Check: raising 2 hands on each side fills both progress bars in ~2 seconds; the 3-second auto-countdown then appears and the game advances to Snip.
5. [ ] Snip: pinching one hand shows a corner pin; pinching both hands draws a live neon rectangle.
6. [ ] Snip: holding both pinches for 1.5 s fills the progress ring and shows "Locked in ✓" with a static corner-mark overlay on the locked rectangle.
7. [ ] Both players locked in → snip thumbnails appear under the countdown overlay with anime.js scale-pop on each digit.
8. [ ] Solve: pieces render scrambled in a 3×3 grid; slidable pieces glow; pinch over a slidable piece lifts it (it floats with the cursor); release over the empty cell performs the slide; correct count increments; slide SFX plays (once real audio is dropped in).
9. [ ] Wrong drop: release away from empty cell — piece returns; no slide SFX.
10. [ ] Win: complete a board → the final screen shows the correct winner name and time, with a new best time highlighted under "Top times".
11. [ ] Timeout: wait for the 5:00 timer to expire with mixed correctness → result based on `correctCount` (higher wins; equal is draw).
12. [ ] Rematch button: returns to Tracking Check with same nicknames.
13. [ ] New players button: returns to Nicknames blank.
14. [ ] Mute button (top-right): toggle silences SFX and music; emoji flips.
15. [ ] Deny camera permission in a fresh incognito window → friendly modal with a working Retry that reloads after re-granting.
16. [ ] FPS (Chrome devtools Performance panel, "Frames per second" meter): sustained ≥ 20 FPS with 4 hands present on the demo laptop.

## Tablet (iPad and Android)

Run on a real device over HTTPS; browser emulation can't reproduce these.

1. [ ] Splash says "Tap to play", and the first tap starts the music.
2. [ ] Nicknames: with the on-screen keyboard open, both fields and "Let's go!" stay visible. The keyboard's Next key moves to the empty field.
3. [ ] The camera picture isn't visibly squashed (thin bars above and below on 4:3 iPads are expected).
4. [ ] The pause button (top-left) opens the menu, and the mute button silences the music.
5. [ ] Turning the tablet upright mid-solve shows "Rotate your tablet" and stops the timer; turning it back resumes.
6. [ ] Switching apps mid-solve and returning shows the pause menu with the timer unchanged and the camera live after Continue.
7. [ ] The screen stays awake through a full round without being touched.

## Dev panel

1. [ ] Without `?dev` in the address, no dev panel appears.
2. [ ] With `?dev`, Next steps through all eight screens, and Auto-play finishes a match.
3. [ ] Win a match with the panel on: the leaderboard doesn't change.

## Performance acceptance

- Run on the actual demo laptop, with the actual webcam, under approximate booth lighting.
- 4 hands present, mid-game (solve phase): MediaPipe detection ≥ 20 FPS, render ≥ 30 FPS.

## Offline boot

1. [ ] Visit production URL while online; let splash render.
2. [ ] DevTools → Application → Service Workers → confirm `service-worker.js` is `activated and running`.
3. [ ] DevTools → Application → Cache Storage → confirm `snap-solve-<version>` holds the app shell (including `/`) and, about a minute after hand tracking starts, `snap-solve-large-v1` holds six files: four under `/mediapipe/` and the two music loops.
4. [ ] DevTools → Network → check "Offline".
5. [ ] Hard refresh (Ctrl/Cmd+Shift+R). Splash must render, tracking-check must work, one full game round must complete.
6. [ ] Confirm the "Offline" pill is visible in bottom-left (network indicator; doesn't itself verify SW cache use).
7. [ ] Toggle Network back online; pill disappears.

## Phones

1. [ ] Open the site on a phone: the "open it on a tablet or computer" splash appears, in both orientations, with no camera prompt.
2. [ ] "Send the link" opens the share sheet.
3. [ ] Open it on an iPad and an Android tablet: the game itself loads.

## Conference-day pre-flight

- [ ] Pre-build with `npm run build && npm run preview`. Bookmark `http://localhost:4173`.
- [ ] Pre-grant Chrome camera permission for both `localhost:4173` and the Vercel URL.
- [ ] Bring a backup USB webcam.
- [ ] Mute button works; verify booth-acceptable volume on lobby + gameplay music.

## Highlights

Needs the R2 variables and CORS policy from the README. Steps 1–4 also work without them.

1. [ ] Play a full match. During it, one player smiles broadly, one opens their mouth wide, and the winner celebrates. Hold each for about a second.
2. [ ] The game stays smooth throughout, on the slowest target tablet too.
3. [ ] When the match ends, "Game over" slides over the whole screen, then up to 3 clips play full screen in turn, the winning move last. The first clip starts about 2 seconds after "Game over" if a moment was caught earlier in the match, even while other clips are still being made. The final screen with the QR code follows. "Skip" goes straight to it.
4. [ ] Each clip is about 10 seconds, shows the reaction or the winning move, and the faces aren't dimmed.
5. [ ] Scan the QR code with a phone: the clips play and "Save" stores the GIF. The phone isn't asked for its camera.
6. [ ] Talk normally for a match: talking alone makes no "can't believe it" clip.
7. [ ] Pause for 20 seconds just before a reaction: the clip has no gap or freeze.
8. [ ] Turn off Wi-Fi before the match ends: the card offers "Save" buttons, and they work.
9. [ ] Leave a result screen open for 10 minutes: the clip previews go away and the QR code still works.
10. [ ] With `?dev`, from normal playing distance, hold each reaction for about a second: celebrate, laugh, hands on head, surprise, frustrated, wink, pout, smile. The panel shows each as "caught".
11. [ ] Stickers and a word appear when the moment happens, follow the right player, and look the same in the recap and the GIF. The winner gets sunglasses and a crown.
