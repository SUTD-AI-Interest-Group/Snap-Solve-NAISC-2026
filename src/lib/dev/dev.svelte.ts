/**
 * State of the dev panel, which opens the game at any screen. App.svelte turns
 * it on when the address has `?dev`; scores aren't saved while it is on.
 */
export const dev = $state({
  enabled: false,
  /** Stop the hand-tracked screens where they are, without the pause menu. */
  frozen: false,
  /** Play both sides with simulated hands. */
  autoplay: false,
  /** The result screen is past its clips. Set beforehand to open it there. */
  final: false,
  /** Bumped on every jump, so a jump within the result screen restarts it. */
  jumps: 0
});
