import { MUSIC_FILES, type MusicName } from './assets';

let current: HTMLAudioElement | null = null;
let currentName: MusicName | null = null;
let muted = false;
// Music sits below SFX in the mix; the master volume (0–1) scales this base.
const MUSIC_BASE = 0.35;
let master = 1;

function applyVolume(a: HTMLAudioElement) {
  a.volume = master * MUSIC_BASE;
  // iPadOS ignores `volume` on media elements, so silence needs `muted`.
  a.muted = muted || master === 0;
}

export function playMusic(name: MusicName) {
  if (currentName === name) return;
  stopMusic();
  const a = new Audio(MUSIC_FILES[name]);
  a.loop = true;
  applyVolume(a);
  a.play().catch((e) => console.warn('music play failed', e));
  current = a;
  currentName = name;
}

/** Start music the browser is holding back. Call from a tap or key press. */
export function unlockMusic() {
  if (current?.paused) current.play().catch(() => {});
}

export function stopMusic() {
  current?.pause();
  current = null;
  currentName = null;
}

export function setMusicMuted(v: boolean) {
  muted = v;
  if (current) applyVolume(current);
}

/** Set the master volume level (0–1). */
export function setMusicVolume(level: number) {
  master = level;
  if (current) applyVolume(current);
}
