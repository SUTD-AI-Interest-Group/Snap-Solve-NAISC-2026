<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { openWebcam, listCameras, type WebcamHandle } from '$lib/vision/webcam';
  import { saveCameraId } from '$lib/vision/cameraStorage';
  import { initHandLandmarker } from '$lib/vision/mediapipe';
  import { initFaceLandmarker } from '$lib/vision/faces';
  import { startFrameLoop } from '$lib/vision/frameLoop';
  import { game, paused, portrait, camera, volume, tracker } from '$lib/store.svelte';
  import { tick as gameTick, getBoardArea } from '$lib/game/tick';
  import { HighlightSession } from '$lib/highlights/session';
  import { LEFTOVER_LIFETIME_MS, REEL_LIFETIME_MS } from '$lib/config';
  import { dropClips, dropLeftovers, runPipeline } from '$lib/highlights/pipeline.svelte';
  import { normalizedPinchDistance, advancePinchState, type PinchState } from '$lib/gesture/pinch';
  import { getCursorPoint } from '$lib/gesture/cursor';
  import { captureSnip } from '$lib/game/snip';
  import { sliceSnipInto9Pieces } from '$lib/game/slicer';
  import { fitStage } from '$lib/render/stage';
  import { resizeCanvasToDisplay, drawVideoMirrored } from '$lib/render/canvas';
  import { drawHandLandmarks } from '$lib/render/drawLandmarks';
  import { drawSnipRect, drawLockedSnip } from '$lib/render/drawSnipRect';
  import { drawBoard } from '$lib/render/drawPuzzle';
  import { CANVAS_COLORS } from '$lib/render/theme';
  import { drawCursor, drawPointer } from '$lib/render/drawCursor';
  import type { Frame, Hand, PlayerHands, PlayerId } from '$lib/vision/types';
  import {
    canPause,
    isHandsPhase,
    type HandGesture,
    type GestureSnapshot,
    type HighlightEvent
  } from '$lib/game/state';
  import { preloadSfx, playSfx, setSfxVolume, resumeSfx } from '$lib/audio/sfx';
  import { enableMusic, playMusic, resumeMusic, setMusicVolume } from '$lib/audio/music';
  import { keepAwake } from '$lib/wakeLock';
  import { cacheForOffline } from '$lib/pwa';
  import { dev } from '$lib/dev/dev.svelte';
  import { autoplayGestures } from '$lib/dev/autoplay';
  import { buildScene, type SceneId } from '$lib/dev/scenes';
  import { scenePlayers, showSampleClips } from '$lib/dev/samples';
  import { fade } from 'svelte/transition';

  import Splash from './Splash.svelte';
  import Nicknames from './Nicknames.svelte';
  import RotatePrompt from './RotatePrompt.svelte';
  import TrackingCheck from './TrackingCheck.svelte';
  import SnipPhase from './SnipPhase.svelte';
  import Countdown from './Countdown.svelte';
  import SolvePhase from './SolvePhase.svelte';
  import ResultScreen from './ResultScreen.svelte';
  import MuteButton from './MuteButton.svelte';
  import OfflineIndicator from './OfflineIndicator.svelte';
  import PauseButton from './PauseButton.svelte';
  import PauseMenu from './PauseMenu.svelte';
  import DevPanel from './DevPanel.svelte';

  let cam: WebcamHandle | null = null;
  let stopLoop: (() => void) | null = null;
  let switching = $state(false);
  let permError = $state<string | null>(null);
  let trackingError = $state<string | null>(null);
  let initializing = $state(true);
  let initToken = 0;
  let canvas: HTMLCanvasElement | undefined = $state();
  let highlights: HighlightSession | null = null;
  let lastFrame: Frame | null = null;
  let lastGestures: GestureSnapshot | null = null;
  let snipCaptureInProgress = false;

  function describeCameraError(e: unknown): string {
    const err = e as { name?: string; message?: string } | null;
    const name = err?.name ?? 'Error';
    switch (name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return 'Camera access was denied. Open the site settings in your browser, set Camera to Allow, then click Retry.';
      case 'NotFoundError':
      case 'DevicesNotFoundError':
        return 'No camera detected. Connect a webcam and click Retry.';
      case 'NotReadableError':
      case 'TrackStartError':
        return 'The camera is busy — another app or tab is using it. Close it and click Retry.';
      case 'OverconstrainedError':
        return 'This camera does not support the requested settings. Try a different camera.';
      case 'AbortError':
        return 'Camera start was interrupted. Click Retry.';
      case 'SecurityError':
        return 'Camera access blocked by the browser (requires HTTPS or localhost).';
      default:
        return `Camera error (${name}): ${err?.message ?? 'unknown'}. Click Retry.`;
    }
  }

  function teardown() {
    stopLoop?.();
    stopLoop = null;
    cam?.stop();
    cam = null;
    camera.stream = null;
  }

  async function init() {
    const myToken = ++initToken;
    permError = null;
    trackingError = null;
    initializing = true;

    // Tear down any partial state from a previous attempt.
    teardown();

    // 1. Start everything that doesn't need the player. The tracker download is
    // by far the slowest step, so it must not wait for the camera prompt.
    const trackerLoad = initHandLandmarker(4);
    trackerLoad
      .then(
        () => (tracker.ready = true),
        () => {} // reported in step 3
      )
      .then(() => {
        // The face model, music and the offline copy are several MB; keep them
        // out of the tracker's way.
        initFaceLandmarker().catch((e) => console.warn('no reaction highlights:', e));
        enableMusic();
        cacheForOffline();
      });
    setSfxVolume(volume.value);
    setMusicVolume(volume.value);
    playMusic('lobby');
    preloadSfx().catch((e) => console.warn('audio init failed (continuing):', e));

    // 2. Camera — this is the only step that legitimately maps to "camera access needed".
    try {
      cam = await openWebcam(camera.selectedId ?? undefined);
    } catch (e) {
      // A stored camera may have been unplugged since last session; fall back
      // to the default once before surfacing an error.
      if (camera.selectedId) {
        try {
          cam = await openWebcam();
          camera.selectedId = null;
          saveCameraId(null);
        } catch {
          if (myToken !== initToken) return;
          permError = describeCameraError(e);
          initializing = false;
          return;
        }
      } else {
        if (myToken !== initToken) return;
        permError = describeCameraError(e);
        initializing = false;
        return;
      }
    }
    if (myToken !== initToken) {
      cam?.stop();
      cam = null;
      return;
    }
    camera.stream = cam.stream;
    // Record the camera we actually opened, then enumerate the rest. Labels
    // only populate after permission is granted, so this must come after open.
    camera.activeId = activeDeviceId(cam) ?? camera.selectedId;
    saveCameraId(camera.activeId);
    const cameras = await listCameras();
    if (myToken !== initToken) {
      cam?.stop();
      cam = null;
      return;
    }
    camera.list = cameras;
    // Reflect the live camera in the selector without retriggering a switch.
    if (camera.selectedId !== camera.activeId) camera.selectedId = camera.activeId;

    // Show the camera right away; hands join in once the tracker is ready.
    startLoop();

    // 3. MediaPipe — wasm + model load. Separate error category.
    try {
      await trackerLoad;
    } catch (e) {
      if (myToken !== initToken) return;
      const msg = (e as { message?: string } | null)?.message ?? String(e);
      trackingError = `Hand tracking failed to load: ${msg}. Check your internet connection and click Retry.`;
      teardown();
      initializing = false;
      return;
    }
    if (myToken !== initToken) return;
    initializing = false;
  }

  function activeDeviceId(c: WebcamHandle): string | null {
    return c.stream.getVideoTracks()[0]?.getSettings().deviceId ?? null;
  }

  function startLoop() {
    if (!cam) return;
    stopLoop = startFrameLoop({
      video: cam.video,
      // The lobby screens don't use hands, so leave the GPU idle there.
      shouldDetect: () => game.state.phase !== 'splash' && game.state.phase !== 'nicknames',
      onFrame: (frame, dt) => {
        const gestures = dev.autoplay ? autoplayGestures(game.state) : framesToGestures(frame, dt);
        lastFrame = frame;
        lastGestures = gestures;
        const held = (portrait.value || dev.frozen) && isHandsPhase(game.state.phase);
        if (!paused.value && !held) {
          const tMs = highlights?.clockMs ?? 0;
          const result = gameTick(game.state, { type: 'tick', dtMs: dt, tMs }, gestures);
          game.state = result.state;
          updateHighlights(dt, result.events, frame);
          reactAudio();
          maybeCaptureLockedSnips();
        }
        draw();
      }
    });
  }

  // Real time rather than the match clock, which stops while the game is paused.
  const onResult = $derived(game.state.phase === 'result');
  $effect(() => {
    if (!onResult) return;
    const leftovers = setTimeout(() => {
      highlights = null;
      dropLeftovers();
    }, LEFTOVER_LIFETIME_MS);
    const everything = setTimeout(dropClips, REEL_LIFETIME_MS);
    return () => {
      clearTimeout(leftovers);
      clearTimeout(everything);
    };
  });

  function abandonMatch() {
    highlights?.dispose();
    highlights = null;
  }

  let jumping = false;

  /** Open any screen directly. Only the dev panel does this. */
  async function jumpTo(id: SceneId) {
    if (!cam || jumping) return;
    // Same as pressing Skip, which keeps the clips of a match that was played.
    if (id === 'final' && game.state.phase === 'result') {
      dev.final = true;
      return;
    }
    const { video } = cam;
    jumping = true;
    try {
      const players = await scenePlayers(game.state, video);
      abandonMatch();
      paused.value = false;
      dev.final = id === 'final';
      const jump = ++dev.jumps;
      game.state = buildScene(id, players);
      if (isHandsPhase(game.state.phase))
        highlights = new HighlightSession({ p1: players.p1.name, p2: players.p2.name });
      if (game.state.phase !== 'result') return;
      // A result screen that is closing clears the clips, so let it go first.
      await tick();
      const cancelled = () => dev.jumps !== jump || game.state.phase !== 'result';
      showSampleClips(video, players, cancelled).catch((e) =>
        console.error('sample clips failed:', e)
      );
    } catch (e) {
      console.error('jump failed:', e);
    } finally {
      jumping = false;
    }
  }

  /** Film the match. The clips are finished off as soon as it ends. */
  function updateHighlights(dt: number, events: HighlightEvent[], frame: Frame) {
    const s = game.state;
    if (s.phase === 'splash' || s.phase === 'nicknames') return abandonMatch();
    if (s.phase === 'trackingCheck' && highlights?.started) abandonMatch();
    if (s.phase === 'trackingCheck')
      highlights ??= new HighlightSession({ p1: s.p1Name, p2: s.p2Name });
    if (!highlights || !cam) return;
    const wasEnded = highlights.ended;
    highlights.update(dt, s, events, frame, cam.video);
    if (s.phase === 'result' && !wasEnded) {
      const meta = {
        p1Name: s.p1.name,
        p2Name: s.p2.name,
        winner: s.winner,
        durationMs: s.durationMs
      };
      runPipeline(highlights, meta).catch((e) => console.error('highlights failed:', e));
    }
    // The rest is up to the pipeline; only the final reaction was left to film.
    if (highlights.done) highlights = null;
  }

  // Re-open the webcam on a different device, reusing the already-loaded
  // MediaPipe model. Driven by the camera selectors on the Nicknames screen
  // and in the pause menu.
  async function switchCamera(deviceId: string) {
    if (switching || initializing || !stopLoop) return;
    switching = true;
    const prevId = camera.activeId;
    stopLoop();
    stopLoop = null;
    cam?.stop();
    cam = null;
    camera.stream = null;
    camera.error = null;
    try {
      cam = await openWebcam(deviceId);
      camera.activeId = activeDeviceId(cam) ?? deviceId;
      camera.stream = cam.stream;
      saveCameraId(camera.activeId);
      // Leave selectedId alone if the user has already picked another camera.
      if (camera.selectedId === deviceId) camera.selectedId = camera.activeId;
      camera.list = await listCameras();
      startLoop();
    } catch (e) {
      // Switch failed (camera busy / removed). Restore the previous camera.
      try {
        cam = await openWebcam(prevId ?? undefined);
        camera.activeId = activeDeviceId(cam) ?? prevId;
        camera.stream = cam.stream;
        saveCameraId(camera.activeId);
        if (camera.selectedId === deviceId) camera.selectedId = camera.activeId;
        camera.error = "That camera couldn't be opened, so the previous one is still in use.";
        startLoop();
      } catch {
        permError = describeCameraError(e);
      }
    } finally {
      switching = false;
    }
  }

  // React to the user picking a different camera in the selector.
  $effect(() => {
    // Checked first so this re-runs when a switch finishes, which picks up any
    // selection made (or cancelled) while it was in progress.
    if (switching || initializing) return;
    const id = camera.selectedId;
    if (id && id !== camera.activeId && stopLoop) {
      switchCamera(id);
    }
  });

  function retry() {
    init();
  }

  const pinches: Record<string, PinchState> = {
    'p1.left': { kind: 'idle', heldMs: 0 },
    'p1.right': { kind: 'idle', heldMs: 0 },
    'p2.left': { kind: 'idle', heldMs: 0 },
    'p2.right': { kind: 'idle', heldMs: 0 }
  };
  let lastSlideCounts = { p1: -1, p2: -1 };
  let lastHeldBy = { p1: false as boolean, p2: false as boolean };
  let prevPhase = '';

  function handToGesture(h: Hand | null, slot: string, dtMs: number): HandGesture {
    if (!h) {
      pinches[slot] = { kind: 'idle', heldMs: 0 };
      return { present: false, pinch: 'idle', cursor: { x: 0, y: 0 } };
    }
    const d = normalizedPinchDistance(h);
    pinches[slot] = advancePinchState(pinches[slot], d, dtMs);
    const k = pinches[slot].kind;
    return {
      present: true,
      pinch: k === 'pinching' ? 'pinching' : k === 'holding' ? 'holding' : 'idle',
      cursor: getCursorPoint(h)
    };
  }

  // Solve phase rule: each player uses ONE hand to drag and swap pieces.
  // When both hands are visible in a player's half, pick the one closest
  // to that player's board horizontally — the hand reaching toward the
  // puzzle. Collapse it into the `left` slot and null the other so the
  // existing pinch + cursor logic naturally tracks a single hand per player.
  function pickSolveHand(hands: PlayerHands, player: PlayerId): PlayerHands {
    if (!hands.left && !hands.right) return { left: null, right: null };
    if (!hands.left && hands.right) return { left: hands.right, right: null };
    if (hands.left && !hands.right) return { left: hands.left, right: null };
    const area = getBoardArea(player);
    const center = area.x + area.w / 2;
    const lc = getCursorPoint(hands.left!);
    const rc = getCursorPoint(hands.right!);
    return Math.abs(lc.x - center) <= Math.abs(rc.x - center)
      ? { left: hands.left, right: null }
      : { left: hands.right, right: null };
  }

  function framesToGestures(f: Frame, dt: number): GestureSnapshot {
    let p1Hands = f.players.p1;
    let p2Hands = f.players.p2;
    if (game.state.phase === 'solve') {
      p1Hands = pickSolveHand(p1Hands, 'p1');
      p2Hands = pickSolveHand(p2Hands, 'p2');
    }
    return {
      p1: {
        left: handToGesture(p1Hands.left, 'p1.left', dt),
        right: handToGesture(p1Hands.right, 'p1.right', dt)
      },
      p2: {
        left: handToGesture(p2Hands.left, 'p2.left', dt),
        right: handToGesture(p2Hands.right, 'p2.right', dt)
      }
    };
  }

  async function maybeCaptureLockedSnips() {
    if (snipCaptureInProgress) return;
    if (game.state.phase !== 'snip' || !cam) return;
    const state = game.state;
    const p1 = state.p1;
    const p2 = state.p2;
    if (p1.kind !== 'locked' || p2.kind !== 'locked') return;
    if (p1.snapshot && p2.snapshot) return;
    snipCaptureInProgress = true;
    try {
      const w = cam.video.videoWidth;
      const h = cam.video.videoHeight;
      // Game state stores rects in mirrored screen coords; the video frame
      // is unmirrored, so flip x before reading pixels.
      const unmirror = (r: { x: number; y: number; w: number; h: number }) => ({
        x: 1 - r.x - r.w,
        y: r.y,
        w: r.w,
        h: r.h
      });
      if (!p1.snapshot) p1.snapshot = await captureSnip(cam.video, unmirror(p1.rect), w, h);
      if (!p2.snapshot) p2.snapshot = await captureSnip(cam.video, unmirror(p2.rect), w, h);
      const [p1Pieces, p2Pieces] = await Promise.all([
        sliceSnipInto9Pieces(p1.snapshot),
        sliceSnipInto9Pieces(p2.snapshot)
      ]);
      game.state = gameTick(
        game.state,
        {
          type: 'snipsCaptured',
          p1Setup: { name: state.p1Name, snip: p1.snapshot, pieces: p1Pieces },
          p2Setup: { name: state.p2Name, snip: p2.snapshot, pieces: p2Pieces }
        },
        {
          p1: {
            left: { present: false, pinch: 'idle', cursor: { x: 0, y: 0 } },
            right: { present: false, pinch: 'idle', cursor: { x: 0, y: 0 } }
          },
          p2: {
            left: { present: false, pinch: 'idle', cursor: { x: 0, y: 0 } },
            right: { present: false, pinch: 'idle', cursor: { x: 0, y: 0 } }
          }
        }
      ).state;
    } catch (e) {
      console.error('snip capture failed', e);
    } finally {
      snipCaptureInProgress = false;
    }
  }

  function reactAudio() {
    const s = game.state;
    // Phase-edge SFX
    if (s.phase !== prevPhase) {
      if (s.phase === 'countdown') playSfx('countdownTick');
      if (s.phase === 'solve') {
        playSfx('countdownGo');
        playMusic('gameplay');
      }
      if (s.phase === 'result') {
        playSfx(s.winner === 'draw' ? 'draw' : 'winFanfare');
        playMusic('lobby');
      }
      if (s.phase === 'splash' || s.phase === 'nicknames' || s.phase === 'trackingCheck') {
        playMusic('lobby');
      }
      prevPhase = s.phase;
    }
    // Slide SFX: detect change in correctCount
    if (s.phase === 'solve') {
      if (lastSlideCounts.p1 !== -1 && s.p1.board.correctCount !== lastSlideCounts.p1)
        playSfx('slide');
      if (lastSlideCounts.p2 !== -1 && s.p2.board.correctCount !== lastSlideCounts.p2)
        playSfx('slide');
      lastSlideCounts.p1 = s.p1.board.correctCount;
      lastSlideCounts.p2 = s.p2.board.correctCount;
      // Pickup SFX: detect heldBy edge
      const h1 = !!s.p1.board.heldBy;
      const h2 = !!s.p2.board.heldBy;
      if (h1 && !lastHeldBy.p1) playSfx('pinch');
      if (h2 && !lastHeldBy.p2) playSfx('pinch');
      lastHeldBy.p1 = h1;
      lastHeldBy.p2 = h2;
    } else {
      lastSlideCounts = { p1: -1, p2: -1 };
      lastHeldBy = { p1: false, p2: false };
    }
  }

  function draw() {
    if (!canvas || !cam) return;
    const cv: HTMLCanvasElement = canvas;
    const view = cv.parentElement!;
    const stage = fitStage(
      view.clientWidth,
      view.clientHeight,
      cam.video.videoWidth,
      cam.video.videoHeight
    );
    cv.style.width = `${stage.w}px`;
    cv.style.height = `${stage.h}px`;
    resizeCanvasToDisplay(cv);
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const showVideo = game.state.phase !== 'splash' && game.state.phase !== 'nicknames';
    if (showVideo) {
      drawVideoMirrored(ctx, cam.video);
      // Dark scrim for legibility
      ctx.fillStyle = CANVAS_COLORS.scrim;
      ctx.fillRect(0, 0, cv.width, cv.height);
    } else {
      ctx.clearRect(0, 0, cv.width, cv.height);
    }

    const showLandmarks = game.state.phase === 'trackingCheck' || game.state.phase === 'snip';
    if (showLandmarks && lastFrame) {
      const p1Color = CANVAS_COLORS.p1;
      const p2Color = CANVAS_COLORS.p2;
      if (lastFrame.players.p1.left) drawHandLandmarks(ctx, lastFrame.players.p1.left, p1Color);
      if (lastFrame.players.p1.right) drawHandLandmarks(ctx, lastFrame.players.p1.right, p1Color);
      if (lastFrame.players.p2.left) drawHandLandmarks(ctx, lastFrame.players.p2.left, p2Color);
      if (lastFrame.players.p2.right) drawHandLandmarks(ctx, lastFrame.players.p2.right, p2Color);
    }

    if (game.state.phase === 'snip') {
      for (const side of ['p1', 'p2'] as const) {
        const ss = game.state[side];
        const color = side === 'p1' ? CANVAS_COLORS.p1 : CANVAS_COLORS.p2;
        if (ss.kind === 'framing' && ss.corner2) {
          const r = {
            x: Math.min(ss.corner1.x, ss.corner2.x),
            y: Math.min(ss.corner1.y, ss.corner2.y),
            w: Math.abs(ss.corner1.x - ss.corner2.x),
            h: Math.abs(ss.corner1.y - ss.corner2.y)
          };
          drawSnipRect(ctx, r, Math.min(1, ss.holdMs / 1500), color);
        } else if (ss.kind === 'locked') {
          drawLockedSnip(ctx, ss.rect, color);
        }
      }
    }

    if (
      game.state.phase === 'solve' ||
      game.state.phase === 'countdown' ||
      game.state.phase === 'result'
    ) {
      // Use the same normalized boxes as the gesture logic so the cursor and
      // the visual grid agree.
      const p1Norm = getBoardArea('p1');
      const p2Norm = getBoardArea('p2');
      const toPx = (n: { x: number; y: number; w: number; h: number }) => ({
        x: n.x * cv.width,
        y: n.y * cv.height,
        w: n.w * cv.width,
        h: n.h * cv.height
      });
      const p1Area = toPx(p1Norm);
      const p2Area = toPx(p2Norm);
      if (game.state.phase === 'solve') {
        drawBoard(ctx, game.state.p1.board, game.state.p1.pieces, p1Area, CANVAS_COLORS.p1Board);
        drawBoard(ctx, game.state.p2.board, game.state.p2.pieces, p2Area, CANVAS_COLORS.p2Board);
      }
      if (game.state.phase === 'countdown') {
        ctx.save();
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(p1Area.x - 8, p1Area.y - 8, p1Area.w + 16, p1Area.h + 16);
        ctx.fillRect(p2Area.x - 8, p2Area.y - 8, p2Area.w + 16, p2Area.h + 16);
        if (game.state.p1.snip)
          ctx.drawImage(game.state.p1.snip, p1Area.x, p1Area.y, p1Area.w, p1Area.h);
        if (game.state.p2.snip)
          ctx.drawImage(game.state.p2.snip, p2Area.x, p2Area.y, p2Area.w, p2Area.h);
        ctx.restore();
      }
      if (game.state.phase === 'result') {
        drawBoard(ctx, game.state.p1.board, game.state.p1.pieces, p1Area, CANVAS_COLORS.p1Board);
        drawBoard(ctx, game.state.p2.board, game.state.p2.pieces, p2Area, CANVAS_COLORS.p2Board);
      }
    }

    // Cursors are drawn LAST so they stay on top of every other layer
    // (snip rects, puzzle boards, countdown overlay). The player needs an
    // unambiguous read on where their hand is while they're aiming.
    if (lastGestures) {
      const p1Color = CANVAS_COLORS.p1;
      const p2Color = CANVAS_COLORS.p2;
      if (game.state.phase === 'snip') {
        const p1Name = game.state.p1Name;
        const p2Name = game.state.p2Name;
        for (const [side, color, name] of [
          ['p1', p1Color, p1Name] as const,
          ['p2', p2Color, p2Name] as const
        ]) {
          const hands = lastGestures[side];
          for (const slot of ['left', 'right'] as const) {
            const h = hands[slot];
            if (!h.present) continue;
            const showLabel = slot === 'left' && (h.pinch === 'holding' || h.pinch === 'pinching');
            drawCursor(ctx, h.cursor, h.pinch, color, showLabel ? name : undefined);
          }
        }
      } else if (game.state.phase === 'solve') {
        // One hand per player (collapsed into the left slot by pickSolveHand).
        // Pointer sits on the index fingertip; selection ring lights up when pinched.
        for (const [side, color] of [['p1', p1Color] as const, ['p2', p2Color] as const]) {
          const h = lastGestures[side].left;
          if (!h.present) continue;
          const selected = h.pinch === 'pinching' || h.pinch === 'holding';
          drawPointer(ctx, h.cursor, selected, color);
        }
      }
    }
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      // The ESC menu is available from hand calibration through the end of the
      // game — every phase except the splash/nicknames lobby screens.
      if (canPause(game.state.phase)) paused.value = !paused.value;
    }
  }

  // Hold the screen awake while players use their hands instead of touching it.
  const handsPhase = $derived(isHandsPhase(game.state.phase));
  $effect(() => {
    keepAwake(handsPhase);
  });

  function onVisibilityChange() {
    if (document.hidden) {
      // Tablets background the page whenever someone hits home or lock. Pause,
      // or the whole absence would come off the timer in one tick.
      if (isHandsPhase(game.state.phase)) paused.value = true;
      return;
    }
    keepAwake(handsPhase);
    // iOS pauses the camera element in the background and leaves it paused.
    if (cam?.video.paused) cam.video.play().catch(() => {});
  }

  // Tablets block sound until the first tap, and suspend it after backgrounding.
  function unlockAudio() {
    resumeSfx();
    resumeMusic();
  }

  onMount(() => {
    dev.enabled = new URLSearchParams(location.search).has('dev');
    const unlockEvents = ['click', 'touchend', 'keydown'] as const;
    window.addEventListener('keydown', onKeydown);
    document.addEventListener('visibilitychange', onVisibilityChange);
    unlockEvents.forEach((e) => window.addEventListener(e, unlockAudio));
    init();
    return () => {
      initToken++; // cancel any in-flight init
      stopLoop?.();
      cam?.stop();
      keepAwake(false);
      window.removeEventListener('keydown', onKeydown);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      unlockEvents.forEach((e) => window.removeEventListener(e, unlockAudio));
    };
  });
</script>

<div class="fixed inset-0 z-0 flex items-center justify-center">
  <canvas bind:this={canvas} class="h-full w-full shrink-0"></canvas>
</div>

<PauseButton />
<MuteButton />
<OfflineIndicator />
<RotatePrompt />

{#if permError || trackingError}
  <div
    class="absolute inset-0 z-50 flex items-center justify-center backdrop-blur-sm"
    style="background: rgba(34, 27, 22, 0.85);"
  >
    <div
      class="max-w-lg rounded-2xl border-2 p-10 text-center"
      style="background: var(--color-bg); border-color: var(--color-primary); color: var(--color-ink);"
    >
      <h3 class="font-display mb-4 text-4xl tracking-tight" style="color: var(--color-primary);">
        {permError ? 'Camera access needed' : 'Setup error'}
      </h3>
      <p class="font-sans text-base leading-relaxed opacity-85 md:text-lg">
        {permError ?? trackingError}
      </p>
      <div class="mt-6 flex justify-center gap-3">
        <button
          class="font-display rounded-xl px-6 py-3 text-lg tracking-wide disabled:opacity-50"
          style="background: var(--color-primary); color: var(--color-bg);"
          disabled={initializing}
          onclick={retry}
        >
          {initializing ? 'Trying…' : 'Retry'}
        </button>
        <button
          class="font-display rounded-xl border-2 px-6 py-3 text-lg tracking-wide"
          style="border-color: var(--color-ink); color: var(--color-ink); opacity: 0.7;"
          onclick={() => location.reload()}
        >
          Reload page
        </button>
      </div>
    </div>
  </div>
{:else}
  {#if game.state.phase === 'splash'}
    <div out:fade={{ duration: 250 }}><Splash /></div>
  {/if}
  {#if game.state.phase === 'nicknames'}
    <div in:fade={{ duration: 250 }}><Nicknames /></div>
  {/if}
  {#if game.state.phase === 'trackingCheck'}<TrackingCheck />{/if}
  {#if game.state.phase === 'snip'}<SnipPhase />{/if}
  {#if game.state.phase === 'countdown'}<Countdown />{/if}
  {#if game.state.phase === 'solve'}<SolvePhase />{/if}
  {#if game.state.phase === 'result'}
    {#key dev.jumps}<ResultScreen />{/key}
  {/if}
{/if}

{#if paused.value}<PauseMenu />{/if}
{#if dev.enabled}<DevPanel onjump={jumpTo} />{/if}
