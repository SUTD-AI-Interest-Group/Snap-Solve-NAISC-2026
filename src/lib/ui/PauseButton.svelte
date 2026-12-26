<script lang="ts">
  import { game, paused } from '$lib/store.svelte';
  import { canPause } from '$lib/game/state';
</script>

{#if canPause(game.state.phase) && !paused.value}
  <button
    class="fixed top-4 left-4 z-50 flex size-14 items-center justify-center rounded-full bg-black/40 transition-all hover:bg-black/60 active:scale-90"
    onclick={() => (paused.value = true)}
    aria-label="Pause"
  >
    <svg class="size-6" viewBox="0 0 24 24" fill="white" aria-hidden="true">
      <rect x="5" y="4" width="5" height="16" rx="1.5" />
      <rect x="14" y="4" width="5" height="16" rx="1.5" />
    </svg>
  </button>
{/if}
