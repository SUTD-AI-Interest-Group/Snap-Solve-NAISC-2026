import { initialState, type GameState } from './game/state';
import { getTopScores, type Score } from './db/leaderboard';
import { loadCameraId } from './vision/cameraStorage';
import { loadVolume } from './audio/volumeStorage';

export const game = $state<{ state: GameState }>({ state: initialState });
export const muted = $state<{ value: boolean }>({ value: false });
// Master audio volume (0–1), seeded from localStorage and applied on init.
export const volume = $state<{ value: number }>({ value: loadVolume() });
export const paused = $state<{ value: boolean }>({ value: false });
// True while a touch device is held upright. Set by RotatePrompt; App.svelte
// freezes the hand-tracked phases until the players rotate back.
export const portrait = $state<{ value: boolean }>({ value: false });
// True once the hand tracker has loaded and can detect hands.
export const tracker = $state<{ ready: boolean }>({ ready: false });
export const leaderboard = $state<{ scores: Score[] }>({ scores: [] });

// Available cameras + the user's current pick. `selectedId` seeds from the
// last-used camera (localStorage); App.svelte owns the camera lifecycle and
// re-opens the webcam when this changes. `activeId` and `stream` describe the
// camera that is actually open (stream is null while switching), and `error`
// explains the last failed switch.
export const camera = $state<{
  list: MediaDeviceInfo[];
  selectedId: string | null;
  activeId: string | null;
  stream: MediaStream | null;
  error: string | null;
}>({
  list: [],
  selectedId: loadCameraId(),
  activeId: null,
  stream: null,
  error: null
});

export async function refreshLeaderboard() {
  try {
    leaderboard.scores = await getTopScores(5);
  } catch (e) {
    console.error('Failed to load leaderboard', e);
    leaderboard.scores = [];
  }
}
