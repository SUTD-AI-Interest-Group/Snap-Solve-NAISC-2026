import { MediaQuery } from 'svelte/reactivity';

/**
 * Matches phones: touch-first devices whose physical screen is under 600 CSS px
 * on its short side. Every iPad and Android tablet is at least that wide, and
 * this uses the screen rather than the window so split view on a tablet still
 * gets the game. No user-agent check, because iPad Safari identifies as a Mac.
 *
 * `+page.svelte` repeats this query in CSS; keep the two in step.
 */
const PHONE_QUERY =
  '(pointer: coarse) and (max-device-width: 599px), (pointer: coarse) and (max-device-height: 599px)';

export const phone = new MediaQuery(PHONE_QUERY, false);
