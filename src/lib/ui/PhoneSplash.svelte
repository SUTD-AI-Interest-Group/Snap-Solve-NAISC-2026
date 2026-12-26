<script lang="ts">
  import { onMount } from 'svelte';
  import { Button } from '$lib/components/ui/button';
  import handPalmSvg from '$lib/icons/hand-palm.svg?raw';

  // A 3×3 puzzle that keeps scrambling and solving itself, using the game's own
  // rule: swap two pieces at a time. slots[piece] is the cell the piece is in.
  const SOLVED = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const SWAPS = [
    [0, 4],
    [2, 7],
    [3, 8],
    [1, 5]
  ];
  const STEP_MS = 900;
  const SOLVED_HOLD_STEPS = 3;

  let slots = $state([...SOLVED]);
  let moving = $state<number[]>([]);

  function swap([a, b]: number[]) {
    [slots[a], slots[b]] = [slots[b], slots[a]];
  }

  onMount(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    SWAPS.forEach(swap);
    let step = 0;
    const timer = setInterval(() => {
      if (step < SWAPS.length) {
        moving = SWAPS[step];
        swap(moving);
      } else {
        moving = [];
      }
      step++;
      if (step > SWAPS.length + SOLVED_HOLD_STEPS) {
        SWAPS.forEach(swap);
        step = 0;
      }
    }, STEP_MS);
    return () => clearInterval(timer);
  });

  let copied = $state(false);

  async function sendLink() {
    const url = location.origin;
    if (navigator.share) {
      // Rejects when the player closes the share sheet, which needs no response.
      await navigator.share({ title: 'Snap & Solve', url }).catch(() => {});
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
      setTimeout(() => (copied = false), 2500);
    } catch {
      // Clipboard blocked: the address is on screen to type in.
    }
  }
</script>

<main class="splash-bg fixed inset-0 overflow-y-auto select-none">
  <div
    class="mx-auto flex min-h-full max-w-md flex-col gap-5 p-6 landscape:max-w-3xl landscape:gap-0 landscape:px-8 landscape:py-4"
  >
    <header class="flex items-baseline gap-3">
      <span class="font-mono text-xs tracking-widest">NAISC 2026</span>
      <span class="font-display text-lg tracking-wide" style="color: var(--color-primary)">
        · SUTD
      </span>
    </header>

    <div
      class="flex flex-1 flex-col items-center justify-center gap-6 landscape:flex-row landscape:gap-10"
    >
      <div class="flex shrink-0 items-center gap-3" aria-hidden="true">
        <div
          class="hand w-12 landscape:max-sm:hidden"
          style="color: var(--color-p1); --scale-x: -1;"
        >
          {@html handPalmSvg}
        </div>
        <div class="board">
          {#each slots as slot, piece (piece)}
            <div
              class="piece"
              class:moving={moving.includes(piece)}
              style:translate="{(slot % 3) * 100}% {Math.floor(slot / 3) * 100}%"
            >
              <div
                class="picture"
                style:background-position="{(piece % 3) * 50}% {Math.floor(piece / 3) * 50}%"
              ></div>
            </div>
          {/each}
        </div>
        <div
          class="hand w-12 landscape:max-sm:hidden"
          style="color: var(--color-p2); --scale-x: 1; animation-delay: 1.7s;"
        >
          {@html handPalmSvg}
        </div>
      </div>

      <div
        class="flex flex-col items-center gap-4 text-center landscape:items-start landscape:gap-3 landscape:text-left"
      >
        <h1
          class="font-display text-[clamp(2.75rem,14vw,4rem)] leading-none tracking-tight whitespace-nowrap drop-shadow-[0_4px_0_rgba(34,27,22,0.15)] landscape:text-[clamp(2rem,6.5vw,3rem)]"
          style="color: var(--color-primary);"
        >
          Snap &amp; Solve
        </h1>
        <p class="text-lg leading-snug font-medium text-balance landscape:text-base">
          Snip a picture with your fingers. Solve the puzzle. Beat your friend.
        </p>
        <p class="leading-snug text-balance opacity-80">
          Two players share one camera, so it needs a bigger screen. Open it on a tablet or computer
          to play.
        </p>
        <Button class="mt-1 h-14 px-8 text-xl landscape:h-12 landscape:text-lg" onclick={sendLink}>
          <span aria-live="polite">{copied ? 'Link copied' : 'Send the link'}</span>
        </Button>
        <p class="text-sm break-all opacity-70 select-text landscape:hidden">{location.host}</p>
      </div>
    </div>
  </div>
</main>

<style>
  .board {
    position: relative;
    width: min(54vw, 30vh);
    min-width: 7.5rem;
    aspect-ratio: 1;
  }
  @media (orientation: landscape) {
    .board {
      width: min(52vh, 26vw);
    }
  }
  .piece {
    position: absolute;
    width: calc(100% / 3);
    height: calc(100% / 3);
    padding: 2px;
    transition: translate 550ms cubic-bezier(0.3, 1.3, 0.5, 1);
  }
  .moving {
    z-index: 1;
  }
  .picture {
    height: 100%;
    border-radius: 0.5rem;
    background: var(--color-accent-yellow) url('/illustrations/capture-moment.svg') no-repeat;
    background-size: 300% 300%;
  }
  .hand {
    animation: splash-hand-pinch 3500ms ease-in-out infinite;
  }
  @media (prefers-reduced-motion: reduce) {
    .hand {
      animation: none;
    }
  }
</style>
