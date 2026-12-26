import { MUSIC_FILES, type MusicName } from './assets';

let current: HTMLAudioElement | null = null;
let currentName: MusicName | null = null;
let enabled = false;
let muted = false;
// Music sits below SFX in the mix; the master volume (0–1) scales this base.
const MUSIC_BASE = 0.35;
let master = 1;

function effectiveVolume(): number {
  return muted ? 0 : master * MUSIC_BASE;
}

/** Choose the current track. It starts once `enableMusic` has been called. */
export function playMusic(name: MusicName) {
  if (currentName === name) return;
  stopMusic();
  currentName = name;
  if (enabled) start(name);
}

/** Allow music to download and play. Held back during startup: tracks are large. */
export function enableMusic() {
  enabled = true;
  if (currentName && !current) start(currentName);
}

/** Retry music the browser blocked or paused. Call from a user gesture. */
export function resumeMusic() {
  if (current?.paused) play(current);
}

function start(name: MusicName) {
  current = new Audio(MUSIC_FILES[name]);
  current.loop = true;
  current.volume = effectiveVolume();
  play(current);
}

function play(a: HTMLAudioElement) {
  a.play().catch((e) => {
    // Expected before the first tap or key press; resumeMusic() retries then.
    if ((e as { name?: string } | null)?.name !== 'NotAllowedError') {
      console.warn('music play failed', e);
    }
  });
}

export function stopMusic() {
  current?.pause();
  current = null;
  currentName = null;
}

export function setMusicMuted(v: boolean) {
  muted = v;
  if (current) current.volume = effectiveVolume();
}

/** Set the master volume level (0–1). */
export function setMusicVolume(level: number) {
  master = level;
  if (current) current.volume = effectiveVolume();
}
